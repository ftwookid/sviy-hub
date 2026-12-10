import { NextResponse } from "next/server";
import { authenticateAdmin, createServiceClient } from "@/lib/serverAuth";
import { connectorsConfigured, consentUrl, findConnector, verifyInvite } from "@/lib/agentConnectors";

function backToProfile(request: Request, params: Record<string, string>) {
  const url = new URL("/profile", new URL(request.url).origin);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  return NextResponse.redirect(url);
}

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

/** From a link the bot sent: `?t=<signed invite>` goes straight to the provider. */
export async function GET(request: Request, { params }: { params: { service: string } }) {
  const def = findConnector(params.service);
  const token = new URL(request.url).searchParams.get("t") ?? "";
  if (!def || !verifyInvite(token, params.service)) {
    return backToProfile(request, { connector: params.service, status: "error", message: "That link is not valid or has expired. Ask the bot for a new one." });
  }
  const admin = createServiceClient();
  if (!admin) return backToProfile(request, { connector: def.service, status: "error", message: "Server is not configured." });

  try {
    return NextResponse.redirect(await consentUrl(admin, def, new URL(request.url).origin, null));
  } catch (caught) {
    return backToProfile(request, { connector: def.service, status: "error", message: caught instanceof Error ? caught.message : "Could not start." });
  }
}
