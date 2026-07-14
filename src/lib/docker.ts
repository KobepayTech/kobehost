import path from "node:path";
import { promises as fs } from "node:fs";
import Docker from "dockerode";
import tar from "tar-fs";

// ---------------------------------------------------------------------------
// Docker wrapper.
//
// Everything that talks to the Docker daemon goes through this module. Today it
// targets the local daemon (socket or DOCKER_HOST). To support remote servers
// over SSH later, this is the single place that needs a new transport — the
// deploy pipeline doesn't care how the connection is made.
// ---------------------------------------------------------------------------

let docker: Docker | null = null;

function getDocker(): Docker {
  if (!docker) {
    // dockerode reads DOCKER_HOST / DOCKER_TLS_VERIFY / certs from the env, and
    // falls back to the default unix socket when DOCKER_HOST is unset.
    docker = new Docker();
  }
  return docker;
}

/** Throws a friendly error if the Docker daemon isn't reachable. */
export async function assertDockerAvailable(): Promise<void> {
  try {
    await getDocker().ping();
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Cannot reach the Docker daemon (${message}). Is Docker running and is ` +
        `the socket/DOCKER_HOST accessible to KobeHost?`,
    );
  }
}

export interface BuildOptions {
  /** Absolute path to the build context (the cloned repo). */
  contextDir: string;
  /** Path to the Dockerfile, relative to contextDir. */
  dockerfilePath: string;
  /** Full image tag to produce, e.g. kobehost/myapp:abc123. */
  tag: string;
  onLog: (line: string) => void;
}

/**
 * Build a Docker image from a local directory using the Docker daemon.
 * Streams build output to `onLog`. Rejects if the build fails.
 */
export async function buildImage(opts: BuildOptions): Promise<void> {
  const { contextDir, dockerfilePath, tag, onLog } = opts;

  // Make sure the Dockerfile actually exists before we ship a tar to the daemon.
  const dockerfileAbs = path.join(contextDir, dockerfilePath);
  try {
    await fs.access(dockerfileAbs);
  } catch {
    throw new Error(
      `No Dockerfile found at "${dockerfilePath}" in the repository. ` +
        `KobeHost's MVP only supports Dockerfile-based builds.`,
    );
  }

  const d = getDocker();
  const tarStream = tar.pack(contextDir, {
    ignore: (name) => {
      const rel = path.relative(contextDir, name);
      return rel === ".git" || rel.startsWith(`.git${path.sep}`);
    },
  });

  const buildStream = (await d.buildImage(tarStream as never, {
    t: tag,
    dockerfile: dockerfilePath,
  })) as NodeJS.ReadableStream;

  await new Promise<void>((resolve, reject) => {
    d.modem.followProgress(
      buildStream,
      (err: Error | null) => {
        if (err) reject(err);
        else resolve();
      },
      (event: { stream?: string; error?: string; errorDetail?: { message?: string } }) => {
        if (event.error) {
          onLog(`\nBUILD ERROR: ${event.error}\n`);
          // followProgress surfaces this via the final callback too, but log it.
        } else if (typeof event.stream === "string") {
          onLog(event.stream);
        }
      },
    );
  });
}

export interface RunOptions {
  /** Container name (unique per application). */
  name: string;
  image: string;
  exposedPort: number;
  hostPort: number;
  env: Record<string, string>;
  onLog: (line: string) => void;
}

export interface RunResult {
  containerId: string;
}

/**
 * Stop and remove any existing container with the same name, then create and
 * start a fresh one from `image` with the requested port mapping.
 */
export async function runContainer(opts: RunOptions): Promise<RunResult> {
  const { name, image, exposedPort, hostPort, env, onLog } = opts;
  const d = getDocker();

  await removeContainerByName(name, onLog);

  const portKey = `${exposedPort}/tcp`;
  const envArray = Object.entries(env).map(([k, v]) => `${k}=${v}`);

  onLog(
    `Starting container "${name}" from ${image} ` +
      `(host:${hostPort} -> container:${exposedPort})\n`,
  );

  const container = await d.createContainer({
    name,
    Image: image,
    Env: envArray,
    ExposedPorts: { [portKey]: {} },
    HostConfig: {
      PortBindings: {
        [portKey]: [{ HostPort: String(hostPort) }],
      },
      RestartPolicy: { Name: "unless-stopped" },
    },
    Labels: {
      "kobehost.managed": "true",
      "kobehost.app": name,
    },
  });

  await container.start();
  onLog(`Container started: ${container.id.slice(0, 12)}\n`);
  return { containerId: container.id };
}

/** Stop and remove a container by name, ignoring "not found". */
export async function removeContainerByName(
  name: string,
  onLog?: (line: string) => void,
): Promise<void> {
  const d = getDocker();
  const containers = await d.listContainers({
    all: true,
    filters: { name: [name] },
  });
  for (const info of containers) {
    // Docker prefixes names with "/"; match exactly to avoid substring hits.
    if (!info.Names.some((n) => n === `/${name}`)) continue;
    const container = d.getContainer(info.Id);
    try {
      onLog?.(`Removing existing container ${info.Id.slice(0, 12)}\n`);
      await container.remove({ force: true });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      onLog?.(`Warning: could not remove old container: ${message}\n`);
    }
  }
}

export interface ContainerState {
  running: boolean;
  status: string;
}

/** Look up the live state of a container by id. Returns null if it's gone. */
export async function inspectContainer(
  containerId: string,
): Promise<ContainerState | null> {
  const d = getDocker();
  try {
    const info = await d.getContainer(containerId).inspect();
    return {
      running: info.State.Running ?? false,
      status: info.State.Status ?? "unknown",
    };
  } catch {
    return null;
  }
}

export async function stopContainer(containerId: string): Promise<void> {
  const d = getDocker();
  try {
    await d.getContainer(containerId).stop();
  } catch {
    // Already stopped or gone — nothing to do.
  }
}
