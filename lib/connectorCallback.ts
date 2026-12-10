import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/serverAuth";
import { completeConsent } from "@/lib/agentConnectors";

/**
 * Providers send the browser here after consent (Google uses the older
 * /api/google/callback, which hands connector states on to `finishConnector`).
 */
export async function finishConnector(request: Request) {
  const url = new URL(request.url);
  const back = (params: Record<string, string>) => {
    const to = new URL("/profile", url.origin);
    Object.entries(params).forEach(([k, v]) => to.searchParams.set(k, v));
    return NextResponse.redirect(to);
  };
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (url.searchParams.get("error") || !code || !state) {
    return back({ status: "error", message: "Access was not granted." });
  }
  const admin = createServiceClient();
  if (!admin) return back({ status: "error", message: "Server is not configured." });
  try {
    const service = await completeConsent(admin, state, code);
    return back({ connector: service, status: "connected" });
  } catch (caught) {
    return back({ status: "error", message: caught instanceof Error ? caught.message : "Could not connect." });
  }
}

