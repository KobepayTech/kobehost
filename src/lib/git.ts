import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface CloneResult {
  /** Absolute path to the cloned working directory. */
  dir: string;
  /** Resolved commit SHA of the checked-out branch. */
  commitSha: string;
}

/**
 * Shallow-clone a Git repository at a specific branch into a fresh temp dir.
 *
 * `onLog` receives human-readable progress lines for the deployment log.
 * The caller is responsible for cleaning up `dir` (see `cleanup`).
 */
export async function cloneRepo(
  gitUrl: string,
  branch: string,
  onLog: (line: string) => void,
): Promise<CloneResult> {
  const base = path.join(os.tmpdir(), "kobehost-builds");
  await fs.mkdir(base, { recursive: true });
  const dir = path.join(base, crypto.randomBytes(8).toString("hex"));

  onLog(`$ git clone --depth 1 --branch ${branch} ${gitUrl}\n`);
  try {
    await execFileAsync(
      "git",
      [
        "clone",
        "--depth",
        "1",
        "--branch",
        branch,
        "--single-branch",
        gitUrl,
        dir,
      ],
      { env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`git clone failed: ${message}`);
  }

  let commitSha = "unknown";
  try {
    const { stdout } = await execFileAsync("git", ["rev-parse", "HEAD"], {
      cwd: dir,
    });
    commitSha = stdout.trim();
  } catch {
    // Non-fatal: we just won't record the SHA.
  }

  onLog(`Cloned at commit ${commitSha.slice(0, 12)}\n`);
  return { dir, commitSha };
}

export async function cleanup(dir: string): Promise<void> {
  await fs.rm(dir, { recursive: true, force: true });
}
