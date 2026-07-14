import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type {
  Application,
  Deployment,
  NewApplicationInput,
} from "./types";

// ---------------------------------------------------------------------------
// Persistence interface.
//
// The rest of the app depends only on `Store`. The current implementation is a
// JSON file guarded by an in-process write lock — zero external services, good
// enough for a single-node MVP. To move to Postgres/Prisma later, implement
// this same interface and swap the export at the bottom of the file.
// ---------------------------------------------------------------------------

export interface Store {
  listApplications(): Promise<Application[]>;
  getApplication(id: string): Promise<Application | null>;
  getApplicationByName(name: string): Promise<Application | null>;
  createApplication(input: NewApplicationInput): Promise<Application>;
  updateApplication(
    id: string,
    patch: Partial<Application>,
  ): Promise<Application>;
  deleteApplication(id: string): Promise<void>;

  listDeployments(applicationId: string): Promise<Deployment[]>;
  getDeployment(id: string): Promise<Deployment | null>;
  createDeployment(applicationId: string): Promise<Deployment>;
  updateDeployment(
    id: string,
    patch: Partial<Deployment>,
  ): Promise<Deployment>;
  appendDeploymentLog(id: string, chunk: string): Promise<void>;
}

interface DbShape {
  applications: Application[];
  deployments: Deployment[];
}

const DATA_DIR = process.env.KOBEHOST_DATA_DIR
  ? path.resolve(process.env.KOBEHOST_DATA_DIR)
  : path.resolve(process.cwd(), "data");

const DB_FILE = path.join(DATA_DIR, "kobehost.json");

function id(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString("hex")}`;
}

function now(): string {
  return new Date().toISOString();
}

class JsonStore implements Store {
  /** Serializes all reads/writes so concurrent requests can't clobber the file. */
  private chain: Promise<unknown> = Promise.resolve();

  private async read(): Promise<DbShape> {
    try {
      const raw = await fs.readFile(DB_FILE, "utf8");
      const parsed = JSON.parse(raw) as Partial<DbShape>;
      return {
        applications: parsed.applications ?? [],
        deployments: parsed.deployments ?? [],
      };
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return { applications: [], deployments: [] };
      }
      throw err;
    }
  }

  private async write(db: DbShape): Promise<void> {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmp = `${DB_FILE}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(db, null, 2), "utf8");
    await fs.rename(tmp, DB_FILE); // atomic replace
  }

  /** Run `fn` with exclusive access to the db. */
  private transaction<T>(fn: (db: DbShape) => T | Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      const db = await this.read();
      const result = await fn(db);
      await this.write(db);
      return result;
    };
    const next = this.chain.then(run, run);
    // Keep the chain alive regardless of individual failures.
    this.chain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  async listApplications(): Promise<Application[]> {
    const db = await this.read();
    return [...db.applications].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
  }

  async getApplication(appId: string): Promise<Application | null> {
    const db = await this.read();
    return db.applications.find((a) => a.id === appId) ?? null;
  }

  async getApplicationByName(name: string): Promise<Application | null> {
    const db = await this.read();
    return db.applications.find((a) => a.name === name) ?? null;
  }

  async createApplication(input: NewApplicationInput): Promise<Application> {
    return this.transaction((db) => {
      if (db.applications.some((a) => a.name === input.name)) {
        throw new Error(`An application named "${input.name}" already exists.`);
      }
      const ts = now();
      const app: Application = {
        id: id("app"),
        name: input.name,
        gitUrl: input.gitUrl,
        branch: input.branch?.trim() || "main",
        buildPack: "dockerfile",
        dockerfilePath: input.dockerfilePath?.trim() || "Dockerfile",
        exposedPort: input.exposedPort ?? 3000,
        hostPort: input.hostPort ?? null,
        envVars: input.envVars ?? {},
        status: "not_deployed",
        containerId: null,
        imageTag: null,
        createdAt: ts,
        updatedAt: ts,
      };
      db.applications.push(app);
      return app;
    });
  }

  async updateApplication(
    appId: string,
    patch: Partial<Application>,
  ): Promise<Application> {
    return this.transaction((db) => {
      const idx = db.applications.findIndex((a) => a.id === appId);
      if (idx === -1) throw new Error(`Application ${appId} not found.`);
      const updated: Application = {
        ...db.applications[idx],
        ...patch,
        id: appId,
        updatedAt: now(),
      };
      db.applications[idx] = updated;
      return updated;
    });
  }

  async deleteApplication(appId: string): Promise<void> {
    await this.transaction((db) => {
      db.applications = db.applications.filter((a) => a.id !== appId);
      db.deployments = db.deployments.filter(
        (d) => d.applicationId !== appId,
      );
    });
  }

  async listDeployments(applicationId: string): Promise<Deployment[]> {
    const db = await this.read();
    return db.deployments
      .filter((d) => d.applicationId === applicationId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getDeployment(depId: string): Promise<Deployment | null> {
    const db = await this.read();
    return db.deployments.find((d) => d.id === depId) ?? null;
  }

  async createDeployment(applicationId: string): Promise<Deployment> {
    return this.transaction((db) => {
      const dep: Deployment = {
        id: id("dep"),
        applicationId,
        status: "queued",
        commitSha: null,
        logs: "",
        startedAt: null,
        finishedAt: null,
        createdAt: now(),
      };
      db.deployments.push(dep);
      return dep;
    });
  }

  async updateDeployment(
    depId: string,
    patch: Partial<Deployment>,
  ): Promise<Deployment> {
    return this.transaction((db) => {
      const idx = db.deployments.findIndex((d) => d.id === depId);
      if (idx === -1) throw new Error(`Deployment ${depId} not found.`);
      const updated: Deployment = {
        ...db.deployments[idx],
        ...patch,
        id: depId,
      };
      db.deployments[idx] = updated;
      return updated;
    });
  }

  async appendDeploymentLog(depId: string, chunk: string): Promise<void> {
    await this.transaction((db) => {
      const dep = db.deployments.find((d) => d.id === depId);
      if (!dep) return;
      dep.logs += chunk;
    });
  }
}

// Reuse a single instance across hot-reloads in dev.
const globalForStore = globalThis as unknown as { kobehostStore?: Store };

export const store: Store = globalForStore.kobehostStore ?? new JsonStore();

if (process.env.NODE_ENV !== "production") {
  globalForStore.kobehostStore = store;
}
