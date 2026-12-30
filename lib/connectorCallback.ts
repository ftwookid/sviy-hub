import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/serverAuth";
import { completeConsent, pendingService, stateFromBot } from "@/lib/agentConnectors";

/** Why a connect did not finish, as a fixed code the public page turns into its own text. */
export type ConnectError = "denied" | "expired" | "invalid" | "server" | "failed";

/**
 * Where a link the bot sent ends: a public page that needs no Sviy Hub sign-in
 * and says only "connected" or which fixed kind of failure — never a message
 * taken from the URL, never an account or a token.
 */
export function toDonePage(origin: string, service: string, outcome: "connected" | ConnectError) {
  const to = new URL("/connect/done", origin);
  to.searchParams.set("service", service);
  if (outcome === "connected") to.searchParams.set("status", "connected");
  else to.searchParams.set("reason", outcome);
  return NextResponse.redirect(to);
}

/**
 * Providers send the browser here after consent (Google uses the older
 * /api/google/callback, which hands connector states on to `finishConnector`).
 * Started from Profile → back to Profile; started from a bot link → the public
 * done page, so nobody has to sign in to the app after signing in to Google.
 */
export async function finishConnector(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const fromBot = Boolean(state && stateFromBot(state));

  const toProfile = (params: Record<string, string>) => {
    const to = new URL("/profile", url.origin);
    Object.entries(params).forEach(([k, v]) => to.searchParams.set(k, v));
    return NextResponse.redirect(to);
  };
  const admin = createServiceClient();
  // Read before the consent is used up, so a failure page can still name the service.
  const service = fromBot && admin && state ? await pendingService(admin, state).catch(() => "") : "";
  const fail = (reason: ConnectError, message: string) =>
    fromBot ? toDonePage(url.origin, service, reason) : toProfile({ status: "error", message });

  if (url.searchParams.get("error") || !code || !state) return fail("denied", "Access was not granted.");
  if (!admin) return fail("server", "Server is not configured.");
  try {
    const done = await completeConsent(admin, state, code);
    // A state minted before the markers: nobody signed in means it came from the bot.
    if (fromBot || !done.startedBy) return toDonePage(url.origin, done.service, "connected");
    return toProfile({ connector: done.service, status: "connected" });
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : "Could not connect.";
    if (fromBot) console.error("Connector consent failed:", message);
    return fail(/expired/i.test(message) ? "expired" : "failed", message);
  }
}
