import { store } from "./store";
import { cloneRepo, cleanup } from "./git";
import {
  assertDockerAvailable,
  buildImage,
  runContainer,
} from "./docker";
import type { Application } from "./types";

const NAMESPACE = process.env.KOBEHOST_NAMESPACE || "kobehost";

/** Tracks in-flight deployments so we don't run two for the same app at once. */
const activeByApp = new Map<string, string>();

export function isDeploying(applicationId: string): boolean {
  return activeByApp.has(applicationId);
}

/**
 * Kick off a deployment for an application. Creates a Deployment record, starts
 * the pipeline in the background, and returns the deployment id immediately so
 * the UI can poll for progress.
 */
export async function startDeployment(app: Application): Promise<string> {
  if (activeByApp.has(app.id)) {
    return activeByApp.get(app.id)!;
  }

  const deployment = await store.createDeployment(app.id);
  activeByApp.set(app.id, deployment.id);

  // Fire-and-forget: the pipeline writes progress to the store as it runs.
  void runPipeline(app, deployment.id).finally(() => {
    activeByApp.delete(app.id);
  });

  return deployment.id;
}

async function runPipeline(
  app: Application,
  deploymentId: string,
): Promise<void> {
  const log = (chunk: string) => {
    // Best-effort; never let a logging failure abort the deploy.
    void store.appendDeploymentLog(deploymentId, chunk);
  };

  let cloneDir: string | null = null;

  try {
    await store.updateDeployment(deploymentId, {
      status: "running",
      startedAt: new Date().toISOString(),
    });
    await store.updateApplication(app.id, { status: "deploying" });

    log(`=== Deploying ${app.name} ===\n`);
    await assertDockerAvailable();

    // 1. Clone
    const { dir, commitSha } = await cloneRepo(app.gitUrl, app.branch, log);
    cloneDir = dir;
    await store.updateDeployment(deploymentId, { commitSha });

    // 2. Build
    const shortSha = commitSha.slice(0, 12);
    const tag = `${NAMESPACE}/${app.name}:${shortSha}`;
    log(`\n=== Building image ${tag} ===\n`);
    await buildImage({
      contextDir: dir,
      dockerfilePath: app.dockerfilePath,
      tag,
      onLog: log,
    });

    // 3. Run
    const hostPort = app.hostPort ?? app.exposedPort;
    log(`\n=== Starting container ===\n`);
    const { containerId } = await runContainer({
      name: `${NAMESPACE}-${app.name}`,
      image: tag,
      exposedPort: app.exposedPort,
      hostPort,
      env: app.envVars,
      onLog: log,
    });

    await store.updateApplication(app.id, {
      status: "running",
      containerId,
      imageTag: tag,
    });
    await store.updateDeployment(deploymentId, {
      status: "success",
      finishedAt: new Date().toISOString(),
    });
    log(
      `\n=== Deployment succeeded ===\n` +
        `App is running on host port ${hostPort}.\n`,
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    log(`\n=== Deployment failed ===\n${message}\n`);
    await store.updateDeployment(deploymentId, {
      status: "failed",
      finishedAt: new Date().toISOString(),
    });
    await store.updateApplication(app.id, { status: "error" });
  } finally {
    if (cloneDir) {
      await cleanup(cloneDir).catch(() => undefined);
    }
  }
}
