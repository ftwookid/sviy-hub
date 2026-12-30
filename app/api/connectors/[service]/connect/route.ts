import { NextResponse } from "next/server";
import { authenticateAdmin, createServiceClient } from "@/lib/serverAuth";
import { connectorsConfigured, consentUrl, findConnector, verifyInvite } from "@/lib/agentConnectors";
import { toDonePage } from "@/lib/connectorCallback";

/** From Profile: returns the consent URL for a signed-in admin. */
export async function POST(request: Request, { params }: { params: { service: string } }) {
  const def = findConnector(params.service);
  if (!def) return NextResponse.json({ error: "Unknown connector." }, { status: 404 });
  if (!connectorsConfigured()) return NextResponse.json({ error: "Connectors are not configured on the server." }, { status: 500 });

  const auth = await authenticateAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const url = await consentUrl(auth.caller.admin, def, new URL(request.url).origin, auth.caller.userId);
    return NextResponse.json({ url });
  } catch (caught) {
    return NextResponse.json({ error: caught instanceof Error ? caught.message : "Could not start." }, { status: 500 });
  }
}

/**
 * From a link the bot sent: `?t=<signed invite>` goes straight to the provider.
 * Nobody is signed in to the app here, so a failure ends on the public
 * /connect/done page, not on Profile behind the sign-in.
 */
export async function GET(request: Request, { params }: { params: { service: string } }) {
  const origin = new URL(request.url).origin;
  const def = findConnector(params.service);
  const token = new URL(request.url).searchParams.get("t") ?? "";
  if (!def || !verifyInvite(token, params.service)) return toDonePage(origin, def?.service ?? "", "invalid");
  const admin = createServiceClient();
  if (!admin) return toDonePage(origin, def.service, "server");

  try {
    return NextResponse.redirect(await consentUrl(admin, def, origin, null));
  } catch (caught) {
    console.error("Connector link failed:", caught instanceof Error ? caught.message : caught);
    return toDonePage(origin, def.service, "failed");
  }
}
