import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/serverAuth";
import { storeAppleCredentials, verifyInvite } from "@/lib/agentConnectors";

/**
 * The /connect/apple form posts here. The signed invite in the link is the only
 * permission; iCloud itself decides whether the password is right.
 */
export async function POST(request: Request) {
  const { t, appleId, password } = (await request.json().catch(() => ({}))) as {
    t?: string;
    appleId?: string;
    password?: string;
  };
  if (!t || !verifyInvite(t, "apple")) {
    return NextResponse.json({ error: "This link has expired. Ask the bot for a new one." }, { status: 403 });
  }
  const admin = createServiceClient();
  if (!admin) return NextResponse.json({ error: "Server is not configured." }, { status: 500 });
  try {
    await storeAppleCredentials(admin, appleId ?? "", password ?? "");
    return NextResponse.json({ ok: true });
  } catch (caught) {
    return NextResponse.json({ error: caught instanceof Error ? caught.message : "Could not connect." }, { status: 400 });
  }
}
