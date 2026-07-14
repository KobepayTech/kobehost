// Core domain types for KobeHost.
//
// These are intentionally persistence-agnostic. The JSON store implements the
// `Store` interface in store.ts; swapping to Postgres/Prisma later means writing
// a new implementation of that interface, not touching the rest of the app.

export type ApplicationStatus =
  | "not_deployed"
  | "deploying"
  | "running"
  | "stopped"
  | "error";

export type BuildPack = "dockerfile";

export interface Application {
  id: string;
  name: string;
  /** Git URL to clone, e.g. https://github.com/owner/repo.git */
  gitUrl: string;
  branch: string;
  buildPack: BuildPack;
  /** Path to the Dockerfile within the repo (relative to root). */
  dockerfilePath: string;
  /** Port the application listens on inside the container. */
  exposedPort: number;
  /** Host port to publish the container on. Defaults to exposedPort. */
  hostPort: number | null;
  /** Environment variables injected into the running container. */
  envVars: Record<string, string>;
  status: ApplicationStatus;
  containerId: string | null;
  imageTag: string | null;
  createdAt: string;
  updatedAt: string;
}

export type DeploymentStatus = "queued" | "running" | "success" | "failed";

export interface Deployment {
  id: string;
  applicationId: string;
  status: DeploymentStatus;
  commitSha: string | null;
  /** Accumulated build + deploy log output. */
  logs: string;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

export type NewApplicationInput = {
  name: string;
  gitUrl: string;
  branch?: string;
  dockerfilePath?: string;
  exposedPort?: number;
  hostPort?: number | null;
  envVars?: Record<string, string>;
};
