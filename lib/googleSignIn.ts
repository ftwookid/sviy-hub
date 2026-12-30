import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/serverAuth";
import { googleRedirectUri } from "@/lib/agentConnectors";

/**
 * "Continue with Google" for accounts that already exist. Server-only.
 *
 * Supabase's own Google provider would need its callback URL registered on
 * the OAuth client, and nobody can edit that client's redirect URIs from here.
 * So the app runs the flow itself with the OAuth client the Drive archive and
 * the bot connectors already use, and Google comes back to the redirect URI
 * that is already registered (`/api/google/callback`). A `gsi_` state tells
 * that callback the browser is signing in, not connecting Drive.
 *
 * Two purposes:
 *   link  — a signed-in user ties their Google account (by its `sub`) to theirs.
 *   login — the login page's button. A linked Google account gets a one-time
 *           Supabase magic-link token the browser trades for a normal session;
 *           an unlinked one is turned away. Nothing here ever creates a user.
 *
 * Security: the state is HMAC-signed and short-lived, and carries the hash of a
 * random value kept in an HttpOnly cookie, so it only works in the browser that
 * started it. The same random value derives the PKCE verifier and the OpenID
 * nonce. The id_token's signature is checked against Google's keys, and its
 * issuer, audience, expiry, nonce and verified email are checked too.
 */

export const SIGNIN_STATE_PREFIX = "gsi_";
export const SIGNIN_COOKIE = "sviy_gsi";
const COOKIE_PATH = "/api/google";
const TTL_MS = 10 * 60_000;
const SCOPE = "openid email";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";

export type SignInPurpose = "login" | "link";

/** Fixed outcomes; the pages map them to their own text, so no URL can make them say anything else. */
export type SignInError = "denied" | "expired" | "not_linked" | "taken" | "unverified" | "server" | "failed";

type StatePayload = { p: SignInPurpose; u?: string; h: string; e: number };

export function googleSignInConfigured() {
  return Boolean(
    process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET && process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

function key() {
  const root = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!root) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set.");
  // Its own key, derived, so a signature made here is never valid anywhere else.
  return crypto.createHmac("sha256", root).update("sviy-hub google sign-in v1").digest();
}

function mac(value: string) {
  return crypto.createHmac("sha256", key()).update(value).digest("base64url");
}

function sha(value: string) {
  return crypto.createHash("sha256").update(value).digest("base64url");
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

const pkceVerifier = (secret: string) => mac(`pkce:${secret}`);
const oidcNonce = (secret: string) => mac(`nonce:${secret}`);

export function signState(payload: StatePayload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${SIGNIN_STATE_PREFIX}${body}.${mac(body)}`;
}

/** The payload, if the state is ours, unexpired, and belongs to the browser holding `cookie`. */
export function verifyState(state: string, cookie: string | undefined, now = Date.now()): StatePayload | null {
  if (!state.startsWith(SIGNIN_STATE_PREFIX) || !cookie) return null;
  const [body, sig] = state.slice(SIGNIN_STATE_PREFIX.length).split(".");
  if (!body || !sig || !safeEqual(sig, mac(body))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as StatePayload;
    if (payload.p !== "login" && payload.p !== "link") return null;
    if (typeof payload.e !== "number" || payload.e < now) return null;
    if (typeof payload.h !== "string" || !safeEqual(payload.h, sha(cookie))) return null;
    if (payload.p === "link" && typeof payload.u !== "string") return null;
    return payload;
  } catch {
    return null;
  }
}

/** The Google consent URL and the cookie that must ride along with it. */
export function startSignIn(origin: string, purpose: SignInPurpose, userId?: string) {
  const secret = crypto.randomBytes(32).toString("base64url");
  const state = signState({ p: purpose, ...(userId ? { u: userId } : {}), h: sha(secret), e: Date.now() + TTL_MS });
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_OAUTH_CLIENT_ID as string,
    redirect_uri: googleRedirectUri(origin),
    response_type: "code",
    scope: SCOPE,
    prompt: "select_account",
    state,
    nonce: oidcNonce(secret),
    code_challenge: sha(pkceVerifier(secret)),
    code_challenge_method: "S256"
  });
  return { url: `https://accounts.google.com/o/oauth2/v2/auth?${params}`, secret };
}

export function setSignInCookie(response: NextResponse, secret: string, secure: boolean) {
  response.cookies.set(SIGNIN_COOKIE, secret, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: COOKIE_PATH,
    maxAge: TTL_MS / 1000
  });
  return response;
}

function clearSignInCookie(response: NextResponse) {
  response.cookies.set(SIGNIN_COOKIE, "", { httpOnly: true, sameSite: "lax", path: COOKIE_PATH, maxAge: 0 });
  return response;
}

// ---------------------------------------------------------------- id_token

type Jwk = crypto.JsonWebKey & { kid?: string };
let certCache: { keys: Jwk[]; until: number } | null = null;

async function googleKeys(force = false): Promise<Jwk[]> {
  if (!force && certCache && certCache.until > Date.now()) return certCache.keys;
  const response = await fetch(CERTS_URL, { cache: "no-store" });
  if (!response.ok) throw new Error(`Google keys answered ${response.status}.`);
  const body = (await response.json()) as { keys?: Jwk[] };
  const maxAge = Number(response.headers.get("cache-control")?.match(/max-age=(\d+)/)?.[1] ?? 3600);
  certCache = { keys: body.keys ?? [], until: Date.now() + Math.min(maxAge, 24 * 3600) * 1000 };
  return certCache.keys;
}

export type GoogleIdentity = { sub: string; email: string };

/**
 * Checks a Google id_token: RS256 signature by one of Google's keys, issuer,
 * audience (and azp), expiry, nonce and a verified email. Throws on anything off.
 * `keys` and `now` are for tests.
 */
export async function verifyGoogleIdToken(
  idToken: string,
  expect: { clientId: string; nonce: string },
  options: { keys?: Jwk[]; now?: number } = {}
): Promise<GoogleIdentity> {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("Malformed id_token.");
  const [h, p, s] = parts;
  const header = JSON.parse(Buffer.from(h, "base64url").toString("utf8")) as { alg?: string; kid?: string };
  if (header.alg !== "RS256") throw new Error("Unexpected id_token algorithm.");

  const find = (list: Jwk[]) => list.find((k) => k.kid === header.kid);
  let jwk = find(options.keys ?? (await googleKeys()));
  if (!jwk && !options.keys) jwk = find(await googleKeys(true));
  if (!jwk) throw new Error("Unknown id_token key.");

  const signatureOk = crypto.verify(
    "RSA-SHA256",
    Buffer.from(`${h}.${p}`),
    crypto.createPublicKey({ key: jwk, format: "jwk" }),
    Buffer.from(s, "base64url")
  );
  if (!signatureOk) throw new Error("Bad id_token signature.");

  const claims = JSON.parse(Buffer.from(p, "base64url").toString("utf8")) as Record<string, unknown>;
  const now = Math.floor((options.now ?? Date.now()) / 1000);
  const skew = 60;
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!ISSUERS.includes(String(claims.iss))) throw new Error("Wrong id_token issuer.");
  if (!aud.includes(expect.clientId)) throw new Error("Wrong id_token audience.");
  if (claims.azp !== undefined && claims.azp !== expect.clientId) throw new Error("Wrong id_token azp.");
  if (typeof claims.exp !== "number" || claims.exp + skew < now) throw new Error("Expired id_token.");
  if (typeof claims.iat === "number" && claims.iat - skew > now) throw new Error("id_token from the future.");
  if (typeof claims.nonce !== "string" || !safeEqual(claims.nonce, expect.nonce)) throw new Error("Wrong id_token nonce.");
  if (typeof claims.sub !== "string" || !claims.sub) throw new Error("No id_token subject.");
  if (typeof claims.email !== "string" || !(claims.email_verified === true || claims.email_verified === "true")) {
    throw new UnverifiedEmail();
  }
  return { sub: claims.sub, email: claims.email.toLowerCase() };
}

class UnverifiedEmail extends Error {
  constructor() {
    super("Google email is not verified.");
  }
}

async function identityFromCode(code: string, origin: string, secret: string) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID as string,
      client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET as string,
      redirect_uri: googleRedirectUri(origin),
      grant_type: "authorization_code",
      code_verifier: pkceVerifier(secret)
    })
  });
  const body = (await response.json().catch(() => ({}))) as { id_token?: string; error?: string };
  if (!response.ok || !body.id_token) throw new Error(body.error || `Google token answered ${response.status}.`);
  return verifyGoogleIdToken(body.id_token, {
    clientId: process.env.GOOGLE_OAUTH_CLIENT_ID as string,
    nonce: oidcNonce(secret)
  });
}

// ---------------------------------------------------------------- links

export type SignInLink = { user_id: string; google_sub: string; google_email: string | null; linked_at: string };

export async function loadLinkForUser(admin: SupabaseClient, userId: string) {
  const { data, error } = await admin.from("google_sign_in_links").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as SignInLink | null) ?? null;
}

export async function unlink(admin: SupabaseClient, userId: string) {
  const { error } = await admin.from("google_sign_in_links").delete().eq("user_id", userId);
  if (error) throw new Error(error.message);
}

/** Ties a Google account to a user. Refuses one already tied to somebody else. */
export async function linkGoogle(admin: SupabaseClient, userId: string, identity: GoogleIdentity) {
  const { data: owner, error } = await admin
    .from("google_sign_in_links")
    .select("user_id")
    .eq("google_sub", identity.sub)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (owner && owner.user_id !== userId) return "taken" as const;
  const { error: saveError } = await admin.from("google_sign_in_links").upsert(
    { user_id: userId, google_sub: identity.sub, google_email: identity.email, linked_at: new Date().toISOString() },
    { onConflict: "user_id" }
  );
  if (saveError) throw new Error(saveError.message);
  return "linked" as const;
}

/**
 * A one-time token for the browser to trade for a session (`verifyOtp`), for
 * the user this Google account is linked to — or null when it is linked to
 * nobody. Only ever for an existing user, looked up by id.
 */
export async function sessionTokenFor(admin: SupabaseClient, sub: string) {
  const { data: link, error } = await admin
    .from("google_sign_in_links")
    .select("user_id")
    .eq("google_sub", sub)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!link) return null;
  const { data: found, error: userError } = await admin.auth.admin.getUserById(link.user_id);
  if (userError || !found.user?.email) throw new Error(userError?.message || "Linked user has no email.");
  const { data, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email: found.user.email });
  if (linkError || !data.properties?.hashed_token) throw new Error(linkError?.message || "No sign-in token.");
  if (data.user?.id !== link.user_id) throw new Error("Sign-in token is for another user.");
  await admin
    .from("google_sign_in_links")
    .update({ last_used_at: new Date().toISOString() })
    .eq("user_id", link.user_id);
  return data.properties.hashed_token;
}

// ---------------------------------------------------------------- callback

function cookieFrom(request: Request) {
  const raw = request.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SIGNIN_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

/** Google came back to `/api/google/callback` with a `gsi_` state. */
export async function finishGoogleSignIn(request: Request) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code");
  const secret = cookieFrom(request);
  const payload = verifyState(state, secret);
  // Without a valid state we cannot know where it started; the login page is the safe place.
  const purpose: SignInPurpose = payload?.p ?? "login";

  const go = (path: string, hash?: string) => {
    const to = new URL(path, url.origin);
    if (hash) to.hash = hash;
    return clearSignInCookie(NextResponse.redirect(to));
  };
  const fail = (reason: SignInError) =>
    purpose === "link" ? go(`/profile?s=google&google=${reason}`) : go(`/login?google=${reason}`);

  if (url.searchParams.get("error")) return fail("denied");
  if (!payload || !secret) return fail("expired");
  if (!code) return fail("failed");
  const admin = createServiceClient();
  if (!admin || !googleSignInConfigured()) return fail("server");

  try {
    const identity = await identityFromCode(code, url.origin, secret);
    if (payload.p === "link") {
      const outcome = await linkGoogle(admin, payload.u as string, identity);
      return go(`/profile?s=google&google=${outcome}`);
    }
    const token = await sessionTokenFor(admin, identity.sub);
    if (!token) return fail("not_linked");
    // In the fragment: it never reaches a server log, and the page clears it at once.
    return go("/login", `gsi=${encodeURIComponent(token)}`);
  } catch (caught) {
    if (caught instanceof UnverifiedEmail) return fail("unverified");
    console.error("Google sign-in failed:", caught instanceof Error ? caught.message : caught);
    return fail("failed");
  }
}
