import { NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/serverAuth";
import { CONNECTORS, connectorsConfigured, loadRows, statusOf } from "@/lib/agentConnectors";

/** Every connector the family bot can use, and whether it is connected. */
export async function GET(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const rows = await loadRows(auth.caller.admin);
    return NextResponse.json({
      configured: connectorsConfigured(),
      connectors: CONNECTORS.map((def) => statusOf(def, rows.find((r) => r.service === def.service)))
    });
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : "Could not load connectors.";
    const missing = /agent_connectors/.test(message);
    return NextResponse.json(
      { error: missing ? "Run supabase/agent-connectors-schema.sql first." : message },
      { status: 500 }
    );
  }
}
