import { NextResponse } from "next/server";
import { store } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Polled by the deployment log viewer for live status + log output.
export async function GET(
  _req: Request,
  { params }: { params: { id: string } },
) {
  const deployment = await store.getDeployment(params.id);
  if (!deployment) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  return NextResponse.json({ deployment });
}
