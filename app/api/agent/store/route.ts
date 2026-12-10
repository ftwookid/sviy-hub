import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/serverAuth";
import { agentKeyValid, storeToken } from "@/lib/agentConnectors";

/** The bot stores a token it minted itself (Vercel, from its own CLI login). */
export async function POST(request: Request) {
  if (!agentKeyValid(request)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const admin = createServiceClient();
  if (!admin) return NextResponse.json({ error: "Server is not configured." }, { status: 500 });
  const { service, token, account } = (await request.json().catch(() => ({}))) as {
    service?: string;
    token?: string;
    account?: string;
  };
  if (!service || !token) return NextResponse.json({ error: "service and token are required." }, { status: 400 });
  try {
    await storeToken(admin, service, token, account ?? null);
    return NextResponse.json({ ok: true });
  } catch (caught) {
    return NextResponse.json({ error: caught instanceof Error ? caught.message : "Could not store." }, { status: 400 });
  }
}
