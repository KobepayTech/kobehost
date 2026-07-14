import { NextResponse } from "next/server";
import { store } from "@/lib/store";
import { inspectContainer, removeContainerByName } from "@/lib/docker";
import type { ApplicationStatus } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NAMESPACE = process.env.KOBEHOST_NAMESPACE || "kobehost";

export async function GET(
  _req: Request,
  { params }: { params: { id: string } },
) {
  const app = await store.getApplication(params.id);
  if (!app) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  // Reconcile stored status with the live container state when we can reach
  // Docker — keeps the dashboard honest if a container died out of band.
  if (app.containerId && app.status !== "deploying") {
    const state = await inspectContainer(app.containerId);
    let nextStatus: ApplicationStatus = app.status;
    if (state === null) nextStatus = "stopped";
    else nextStatus = state.running ? "running" : "stopped";
    if (nextStatus !== app.status) {
      await store.updateApplication(app.id, { status: nextStatus });
      app.status = nextStatus;
    }
  }

  const deployments = await store.listDeployments(app.id);
  return NextResponse.json({ application: app, deployments });
}

export async function DELETE(
  _req: Request,
  { params }: { params: { id: string } },
) {
  const app = await store.getApplication(params.id);
  if (!app) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  // Best-effort container cleanup; don't block deletion on Docker reachability.
  await removeContainerByName(`${NAMESPACE}-${app.name}`).catch(
    () => undefined,
  );
  await store.deleteApplication(app.id);
  return NextResponse.json({ ok: true });
}
