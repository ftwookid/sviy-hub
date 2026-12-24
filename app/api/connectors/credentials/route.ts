import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/serverAuth";
import { storeAppleCredentials, storeGroqKey, storeIcloudWebCredentials, verifyInvite } from "@/lib/agentConnectors";

/**
 * The /connect/apple, /connect/icloud and /connect/groq forms post here. The signed invite in the link is the only
 * permission; iCloud itself decides whether the password is right.
 */
export async function POST(request: Request) {
  const { t, appleId, password, service = "apple" } = (await request.json().catch(() => ({}))) as {
    service?: string;
    t?: string;
    appleId?: string;
    password?: string;
  };
  if (!t || !["apple", "icloud", "groq"].includes(service) || !verifyInvite(t, service)) {
    return NextResponse.json({ error: "This link has expired. Ask the bot for a new one." }, { status: 403 });
  }
  const admin = createServiceClient();
  if (!admin) return NextResponse.json({ error: "Server is not configured." }, { status: 500 });
  try {
    if (service === "groq") await storeGroqKey(admin, password ?? "");
    else if (service === "icloud") await storeIcloudWebCredentials(admin, appleId ?? "", password ?? "");
    else await storeAppleCredentials(admin, appleId ?? "", password ?? "");
    return NextResponse.json({ ok: true });
  } catch (caught) {
    return NextResponse.json({ error: caught instanceof Error ? caught.message : "Could not connect." }, { status: 400 });
  }
}
