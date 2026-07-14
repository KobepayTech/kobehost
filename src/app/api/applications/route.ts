import { NextResponse } from "next/server";
import { store } from "@/lib/store";
import type { NewApplicationInput } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const apps = await store.listApplications();
  return NextResponse.json({ applications: apps });
}

export async function POST(req: Request) {
  let body: Partial<NewApplicationInput>;
  try {
    body = (await req.json()) as Partial<NewApplicationInput>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = body.name?.trim();
  const gitUrl = body.gitUrl?.trim();

  if (!name || !gitUrl) {
    return NextResponse.json(
      { error: "Both 'name' and 'gitUrl' are required." },
      { status: 400 },
    );
  }
  if (!/^[a-z0-9][a-z0-9-]{0,38}[a-z0-9]$/.test(name)) {
    return NextResponse.json(
      {
        error:
          "Name must be lowercase letters, digits and dashes (used in image/container names).",
      },
      { status: 400 },
    );
  }

  const exposedPort = Number(body.exposedPort ?? 3000);
  if (!Number.isInteger(exposedPort) || exposedPort < 1 || exposedPort > 65535) {
    return NextResponse.json(
      { error: "exposedPort must be a valid port number." },
      { status: 400 },
    );
  }

  const hostPort =
    body.hostPort === undefined || body.hostPort === null
      ? null
      : Number(body.hostPort);
  if (
    hostPort !== null &&
    (!Number.isInteger(hostPort) || hostPort < 1 || hostPort > 65535)
  ) {
    return NextResponse.json(
      { error: "hostPort must be a valid port number." },
      { status: 400 },
    );
  }

  try {
    const app = await store.createApplication({
      name,
      gitUrl,
      branch: body.branch,
      dockerfilePath: body.dockerfilePath,
      exposedPort,
      hostPort,
      envVars: body.envVars ?? {},
    });
    return NextResponse.json({ application: app }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
