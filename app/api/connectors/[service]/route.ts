import { NextResponse } from "next/server";
import { authenticateAdmin } from "@/lib/serverAuth";
import { disconnect, findConnector } from "@/lib/agentConnectors";

/** Cuts the bot off from one service. */
export async function DELETE(request: Request, { params }: { params: { service: string } }) {
  const auth = await authenticateAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!findConnector(params.service)) return NextResponse.json({ error: "Unknown connector." }, { status: 404 });

  await disconnect(auth.caller.admin, params.service);
  return NextResponse.json({ ok: true });
}
