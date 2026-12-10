import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/serverAuth";
import { CONNECTORS, accessTokenFor, agentKeyValid, loadRows, statusOf } from "@/lib/agentConnectors";

/**
 * The family bot asks here for a token. `x-agent-key` is the only credential;
 * the answer is a short-lived access token, never the refresh token.
 *   GET            → which connectors are connected
 *   POST {service} → a live token for one of them
 */
export async function GET(request: Request) {
  if (!agentKeyValid(request)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const admin = createServiceClient();
  if (!admin) return NextResponse.json({ error: "Server is not configured." }, { status: 500 });
  const rows = await loadRows(admin);
  return NextResponse.json({
    connectors: CONNECTORS.map((def) => statusOf(def, rows.find((r) => r.service === def.service)))
  });
}

export async function POST(request: Request) {
  if (!agentKeyValid(request)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const admin = createServiceClient();
  if (!admin) return NextResponse.json({ error: "Server is not configured." }, { status: 500 });
  const { service } = (await request.json().catch(() => ({}))) as { service?: string };
  try {
    return NextResponse.json(await accessTokenFor(admin, String(service ?? "")));
  } catch (caught) {
    return NextResponse.json({ error: caught instanceof Error ? caught.message : "No token." }, { status: 409 });
  }
}
