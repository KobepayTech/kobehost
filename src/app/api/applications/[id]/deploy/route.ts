import { NextResponse } from "next/server";
import { store } from "@/lib/store";
import { startDeployment } from "@/lib/deploy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: { id: string } },
) {
  const app = await store.getApplication(params.id);
  if (!app) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const deploymentId = await startDeployment(app);
  return NextResponse.json({ deploymentId }, { status: 202 });
}
