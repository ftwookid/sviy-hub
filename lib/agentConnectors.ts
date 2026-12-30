import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Connectors for the family bot.
 *
 * The bot (Claude on the home PC) does not borrow the connectors of anybody's
 * Claude account. Each service it may use is connected here — from Profile or
 * from a signed link the bot sends — and the bot asks `/api/agent/token` for a
 * short-lived token when it needs one. Refresh tokens never leave the server.
 *
 * Server-only: this module reads secrets.
 */

export type ConnectorKind = "google" | "dcr" | "token" | "credentials";

export type ConnectorDef = {
  service: string;
  name: string;
  detail: string;
  kind: ConnectorKind;
  scope?: string;
  authorizeUrl?: string;
  tokenUrl?: string;
  registerUrl?: string;
  /** MCP endpoint the bot points Claude Code at, with the token as a header. */
  mcpUrl?: string;
};

const SUPABASE_REF = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").match(/https:\/\/([a-z0-9]+)\./)?.[1] ?? "";

export const CONNECTORS: ConnectorDef[] = [
  {
    service: "google",
    name: "Google",
    detail: "Gmail, Calendar and Drive",
    kind: "google",
    scope: [
      "openid",
      "email",
      "https://www.googleapis.com/auth/gmail.modify",
      // Gmail filters and labels settings (e.g. muting one shared calendar's mails).
      "https://www.googleapis.com/auth/gmail.settings.basic",
      "https://www.googleapis.com/auth/calendar",
      "https://www.googleapis.com/auth/drive"
    ].join(" ")
  },
  {
    // Yana's own Gmail: the bot finds invoices and receipts in it (files them on
    // the family Drive through the "google" connector), and at her request sorts
    // her mail and edits her labels and filters.
    service: "google-yana",
    name: "Gmail (Yana)",
    detail: "Yana's mail: receipts, labels and filters",
    kind: "google",
    scope: [
      "openid",
      "email",
      "https://www.googleapis.com/auth/gmail.modify",
      "https://www.googleapis.com/auth/gmail.settings.basic"
    ].join(" ")
  },
  {
    // Ivan's Google Cloud project (the one that owns the app's OAuth client).
    // Gmail push: Gmail posts "new mail" into a Pub/Sub topic there and the bot
    // on the home PC receives it at once (bridge/gmail-push.mjs), no polling.
    service: "google-cloud",
    name: "Google Cloud",
    detail: "Pub/Sub for instant Gmail notifications",
    kind: "google",
    scope: ["openid", "email", "https://www.googleapis.com/auth/cloud-platform"].join(" ")
  },
  {
    service: "supabase",
    name: "Supabase",
    detail: "The app's database",
    kind: "dcr",
    scope: "",
    authorizeUrl: "https://api.supabase.com/v1/oauth/authorize",
    tokenUrl: "https://api.supabase.com/v1/oauth/token",
    registerUrl: "https://api.supabase.com/platform/oauth/apps/register",
    mcpUrl: `https://mcp.supabase.com/mcp${SUPABASE_REF ? `?project_ref=${SUPABASE_REF}` : ""}`
  },
  {
    // iCloud has no OAuth for third parties: the owner makes an app-specific
    // password at appleid.apple.com and types it into the platform's own form
    // (/connect/apple), never into a chat. CalDAV takes it as Basic auth.
    service: "apple",
    name: "Apple iCloud",
    detail: "Family calendar",
    kind: "credentials"
  },
  {
    // Notes and Reminders live in CloudKit, which only answers an icloud.com
    // web session: the normal Apple ID password plus a one-time 2FA code. The
    // password is typed into /connect/icloud and stored encrypted; the login
    // itself (and the 2FA code) happens on the home PC (bridge/icloud.py), which
    // keeps the trusted session.
    service: "icloud",
    name: "iCloud Notes & Reminders",
    detail: "Apple Notes and Reminders",
    kind: "credentials"
  },
  {
    // Groq: free cloud speech-to-text (Whisper large-v3) for voice messages, so
    // the home PC does not run the model (Ivan, 2026-12-23). Groq has no OAuth:
    // the owner creates an API key at console.groq.com and pastes it into
    // /connect/groq. It is checked against Groq first, then stored encrypted.
    service: "groq",
    name: "Groq",
    detail: "Voice messages to text (free Whisper)",
    kind: "credentials"
  },
  {
    service: "vercel",
    name: "Vercel",
    detail: "Builds and deploys, through the Vercel login on the home PC",
    kind: "token"
  }
];

export function findConnector(service: string) {
  return CONNECTORS.find((c) => c.service === service) ?? null;
}

// ---------------------------------------------------------------- secrets

function encKey() {
  const raw = process.env.CONNECTOR_ENC_KEY;
  if (!raw) throw new Error("CONNECTOR_ENC_KEY is not set.");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("CONNECTOR_ENC_KEY must be 32 bytes, base64.");
  return key;
}

export function connectorsConfigured() {
  return Boolean(process.env.CONNECTOR_ENC_KEY && process.env.AGENT_KEY);
}

export function encrypt(plain: string | null | undefined) {
  if (!plain) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encKey(), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, body, cipher.getAuthTag()]).toString("base64");
}

export function decrypt(sealed: string | null | undefined) {
  if (!sealed) return null;
  const raw = Buffer.from(sealed, "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", encKey(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(raw.length - 16));
  return Buffer.concat([decipher.update(raw.subarray(12, raw.length - 16)), decipher.final()]).toString("utf8");
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** The bot authenticates with the shared AGENT_KEY in `x-agent-key`. */
export function agentKeyValid(request: Request) {
  const expected = process.env.AGENT_KEY;
  const given = request.headers.get("x-agent-key") ?? "";
  return Boolean(expected && given && safeEqual(given, expected));
}

/**
 * A link the bot can send: `base64url({s, e}).hmac`. Whoever opens it starts
 * the consent flow for that one service; the provider's own sign-in is what
 * decides whose account gets connected.
 */
export function verifyInvite(token: string, service: string) {
  const key = process.env.AGENT_KEY;
  if (!key) return false;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return false;
  const expected = crypto.createHmac("sha256", key).update(payload).digest("base64url");
  if (!safeEqual(sig, expected)) return false;
  try {
    const body = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return body.s === service && typeof body.e === "number" && body.e > Date.now();
  } catch {
    return false;
  }
}

/** The same signed invite, minted by the server (for a form the owner opens from Profile). */
export function signInvite(service: string, minutes: number) {
  const key = process.env.AGENT_KEY;
  if (!key) throw new Error("AGENT_KEY is not set.");
  const payload = Buffer.from(JSON.stringify({ s: service, e: Date.now() + minutes * 60_000 })).toString("base64url");
  return `${payload}.${crypto.createHmac("sha256", key).update(payload).digest("base64url")}`;
}

// ---------------------------------------------------------------- rows

export type ConnectorRow = {
  service: string;
  account: string | null;
  scope: string | null;
  access_token_enc: string | null;
  refresh_token_enc: string | null;
  expires_at: string | null;
  client_id: string | null;
  client_secret_enc: string | null;
  client_redirect: string | null;
  connected_by: string | null;
  connected_at: string | null;
  last_used_at: string | null;
  last_error: string | null;
};

export async function loadRows(admin: SupabaseClient) {
  const { data, error } = await admin.from("agent_connectors").select("*");
  if (error) throw new Error(error.message);
  return (data ?? []) as ConnectorRow[];
}

export async function loadRow(admin: SupabaseClient, service: string) {
  const { data, error } = await admin.from("agent_connectors").select("*").eq("service", service).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as ConnectorRow | null) ?? null;
}

async function saveRow(admin: SupabaseClient, row: Partial<ConnectorRow> & { service: string }) {
  const { error } = await admin
    .from("agent_connectors")
    .upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: "service" });
  if (error) throw new Error(error.message);
}

export type ConnectorStatus = {
  service: string;
  name: string;
  detail: string;
  kind: ConnectorKind;
  connected: boolean;
  account: string | null;
  connectedAt: string | null;
  lastUsedAt: string | null;
  lastError: string | null;
};

export function statusOf(def: ConnectorDef, row: ConnectorRow | undefined): ConnectorStatus {
  const connected = Boolean(row && (row.refresh_token_enc || row.access_token_enc));
  return {
    service: def.service,
    name: def.name,
    detail: def.detail,
    kind: def.kind,
    connected,
    account: connected ? row?.account ?? null : null,
    connectedAt: connected ? row?.connected_at ?? null : null,
    lastUsedAt: connected ? row?.last_used_at ?? null : null,
    lastError: row?.last_error ?? null
  };
}

export async function disconnect(admin: SupabaseClient, service: string) {
  await saveRow(admin, {
    service,
    account: null,
    scope: null,
    access_token_enc: null,
    refresh_token_enc: null,
    expires_at: null,
    connected_at: null,
    last_error: null
  });
}

// ---------------------------------------------------------------- consent

export function googleRedirectUri(origin: string) {
  return process.env.GOOGLE_OAUTH_REDIRECT_URI || `${origin}/api/google/callback`;
}

export function connectorRedirectUri(origin: string) {
  return `${origin}/api/connectors/callback`;
}

/** A state value marks itself as a connector state so the shared Google callback can tell. */
export const STATE_PREFIX = "agc_";

/**
 * And who started it: `agc_b.` a link the bot sent (nobody signed in, so it
 * ends on the public /connect/done page), `agc_p.` Profile. base64url has no
 * dot, so a state minted before these markers can never look like either.
 */
const BOT_STATE = `${STATE_PREFIX}b.`;
const PROFILE_STATE = `${STATE_PREFIX}p.`;

export function stateFromBot(state: string) {
  return state.startsWith(BOT_STATE);
}

function sha(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

/**
 * Supabase hands out OAuth clients on request, but forgets one that has not
 * been used within minutes ("Unrecognized client_id"). So every consent gets a
 * fresh client; the one that completes is kept, and refreshes use it.
 */
async function registerClient(def: ConnectorDef, redirect: string) {
  const response = await fetch(def.registerUrl as string, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "Sviy Hub family bot",
      redirect_uris: [redirect],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "client_secret_post"
    })
  });
  const body = (await response.json().catch(() => ({}))) as { client_id?: string; client_secret?: string; error?: string };
  if (!response.ok || !body.client_id) throw new Error(body.error || `Could not register with ${def.name}.`);
  return { clientId: body.client_id, clientSecret: body.client_secret ?? null };
}

/** Where to send the browser to grant access. */
export async function consentUrl(admin: SupabaseClient, def: ConnectorDef, origin: string, userId: string | null) {
  if (def.kind === "token") throw new Error(`${def.name} is connected from the bot, not from a link.`);
  if (def.kind === "credentials") {
    return `${origin}/connect/${def.service}?t=${signInvite(def.service, 30)}`;
  }
  const state = (userId ? PROFILE_STATE : BOT_STATE) + crypto.randomBytes(24).toString("base64url");
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  const redirect = def.kind === "google" ? googleRedirectUri(origin) : connectorRedirectUri(origin);
  const client = def.kind === "dcr" ? await registerClient(def, redirect) : null;
  // The pending consent carries its own client, so an unfinished link can never
  // replace the client a live connection refreshes with.
  const pendingVerifier = client
    ? JSON.stringify({ v: verifier, c: client.clientId, s: encrypt(client.clientSecret) })
    : verifier;

  const { error } = await admin.from("agent_oauth_states").insert({
    state_hash: sha(state),
    service: def.service,
    user_id: userId,
    code_verifier: pendingVerifier,
    redirect_uri: redirect,
    expires_at: new Date(Date.now() + 15 * 60_000).toISOString()
  });
  if (error) throw new Error(error.message);

  if (def.kind === "google") {
    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID as string,
      redirect_uri: redirect,
      response_type: "code",
      scope: def.scope as string,
      access_type: "offline",
      prompt: "consent",
      state,
      code_challenge: challenge,
      code_challenge_method: "S256"
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
  }

  if (!client) throw new Error("No client.");
  const params = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: redirect,
    response_type: "code",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256"
  });
  if (def.scope) params.set("scope", def.scope);
  return `${def.authorizeUrl}?${params}`;
}

type TokenBody = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  id_token?: string;
  scope?: string;
  error?: string;
  error_description?: string;
};

function emailFromIdToken(idToken?: string) {
  try {
    const claims = JSON.parse(Buffer.from((idToken ?? "").split(".")[1] ?? "", "base64url").toString("utf8"));
    return typeof claims.email === "string" ? claims.email : null;
  } catch {
    return null;
  }
}

async function postToken(url: string, form: Record<string, string>) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(form)
  });
  const body = (await response.json().catch(() => ({}))) as TokenBody;
  if (!response.ok || !body.access_token) {
    throw new Error(body.error_description || body.error || `Token request failed (${response.status}).`);
  }
  return body;
}

async function supabaseAccount(accessToken: string) {
  try {
    const response = await fetch("https://api.supabase.com/v1/organizations", {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    const orgs = (await response.json()) as Array<{ name?: string }>;
    return Array.isArray(orgs) && orgs[0]?.name ? `Org: ${orgs[0].name}` : null;
  } catch {
    return null;
  }
}

/** Which service a pending consent is for (to name it on a failure page), without using it up. */
export async function pendingService(admin: SupabaseClient, state: string) {
  const { data } = await admin.from("agent_oauth_states").select("service").eq("state_hash", sha(state)).maybeSingle();
  return (data?.service as string | undefined) ?? "";
}

/** Finishes a consent: trades the code for tokens and stores them. Returns the service and who started it. */
export async function completeConsent(admin: SupabaseClient, state: string, code: string) {
  const { data: pending } = await admin
    .from("agent_oauth_states")
    .select("*")
    .eq("state_hash", sha(state))
    .maybeSingle();
  await admin.from("agent_oauth_states").delete().eq("state_hash", sha(state));
  if (!pending || new Date(pending.expires_at).getTime() < Date.now()) {
    throw new Error("That link expired. Ask the bot for a new one.");
  }
  const def = findConnector(pending.service);
  if (!def) throw new Error("Unknown connector.");

  const previous = await loadRow(admin, def.service);
  let verifier = pending.code_verifier as string;
  let pendingClient: { c: string; s: string | null } | null = null;
  if (def.kind === "dcr") {
    const parsed = JSON.parse(verifier);
    verifier = parsed.v;
    pendingClient = { c: parsed.c, s: parsed.s ?? null };
  }
  let body: TokenBody;
  let account: string | null = null;

  if (def.kind === "google") {
    body = await postToken("https://oauth2.googleapis.com/token", {
      code,
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID as string,
      client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET as string,
      redirect_uri: pending.redirect_uri,
      grant_type: "authorization_code",
      code_verifier: verifier
    });
    account = emailFromIdToken(body.id_token);
  } else {
    const form: Record<string, string> = {
      code,
      client_id: pendingClient?.c as string,
      redirect_uri: pending.redirect_uri,
      grant_type: "authorization_code",
      code_verifier: verifier
    };
    const secret = decrypt(pendingClient?.s);
    if (secret) form.client_secret = secret;
    body = await postToken(def.tokenUrl as string, form);
    account = await supabaseAccount(body.access_token as string);
  }

  const refresh = body.refresh_token ?? decrypt(previous?.refresh_token_enc);
  await saveRow(admin, {
    service: def.service,
    account,
    scope: body.scope ?? def.scope ?? null,
    access_token_enc: encrypt(body.access_token),
    refresh_token_enc: encrypt(refresh),
    expires_at: new Date(Date.now() + (body.expires_in ?? 3600) * 1000).toISOString(),
    connected_by: pending.user_id,
    ...(pendingClient
      ? { client_id: pendingClient.c, client_secret_enc: pendingClient.s, client_redirect: pending.redirect_uri }
      : {}),
    connected_at: new Date().toISOString(),
    last_error: null
  });
  return { service: def.service, startedBy: (pending.user_id as string | null) ?? null };
}

// ---------------------------------------------------------------- for the bot

/** A live access token for the bot, refreshed when it is within a minute of expiring. */
export async function accessTokenFor(admin: SupabaseClient, service: string) {
  const def = findConnector(service);
  if (!def) throw new Error("Unknown connector.");
  const row = await loadRow(admin, service);
  if (!row || !(row.access_token_enc || row.refresh_token_enc)) {
    throw new Error(`${def.name} is not connected. Connect it in Sviy Hub → Profile → Connectors.`);
  }

  const expires = row.expires_at ? new Date(row.expires_at).getTime() : Infinity;
  let token = decrypt(row.access_token_enc);
  let expiresAt = row.expires_at;

  if (!token || expires - 60_000 < Date.now()) {
    const refresh = decrypt(row.refresh_token_enc);
    if (!refresh) throw new Error(`${def.name} access expired. Reconnect it in Profile.`);
    try {
      let body: TokenBody;
      if (def.kind === "google") {
        body = await postToken("https://oauth2.googleapis.com/token", {
          refresh_token: refresh,
          client_id: process.env.GOOGLE_OAUTH_CLIENT_ID as string,
          client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET as string,
          grant_type: "refresh_token"
        });
      } else {
        const form: Record<string, string> = {
          refresh_token: refresh,
          client_id: row.client_id as string,
          grant_type: "refresh_token"
        };
        const secret = decrypt(row.client_secret_enc);
        if (secret) form.client_secret = secret;
        body = await postToken(def.tokenUrl as string, form);
      }
      token = body.access_token as string;
      expiresAt = new Date(Date.now() + (body.expires_in ?? 3600) * 1000).toISOString();
      await saveRow(admin, {
        service,
        access_token_enc: encrypt(token),
        refresh_token_enc: encrypt(body.refresh_token ?? refresh),
        expires_at: expiresAt,
        last_error: null
      });
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Refresh failed.";
      await saveRow(admin, { service, last_error: message });
      throw new Error(`${def.name}: ${message}. Reconnect it in Profile.`);
    }
  }

  await admin.from("agent_connectors").update({ last_used_at: new Date().toISOString() }).eq("service", service);
  return { accessToken: token as string, expiresAt, account: row.account, mcpUrl: def.mcpUrl ?? null };
}

/** For connectors the bot sets up itself (a Vercel token minted from its own CLI login). */
export async function storeToken(admin: SupabaseClient, service: string, token: string, account: string | null) {
  const def = findConnector(service);
  if (!def || def.kind !== "token") throw new Error("Only token connectors can be stored this way.");
  await saveRow(admin, {
    service,
    account,
    access_token_enc: encrypt(token),
    refresh_token_enc: null,
    expires_at: null,
    connected_at: new Date().toISOString(),
    last_error: null
  });
}

/**
 * Checks an Apple ID + app-specific password against iCloud CalDAV and, if
 * iCloud accepts them, stores them encrypted. Wrong ones are never saved.
 */
export async function storeAppleCredentials(admin: SupabaseClient, appleId: string, password: string) {
  const id = appleId.trim();
  const pass = password.replace(/\s+/g, "");
  if (!id || !pass) throw new Error("Enter the Apple ID and the app-specific password.");
  const response = await fetch("https://caldav.icloud.com/", {
    method: "PROPFIND",
    headers: {
      Authorization: `Basic ${Buffer.from(`${id}:${pass}`).toString("base64")}`,
      Depth: "0",
      "Content-Type": "application/xml; charset=utf-8"
    },
    body: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>'
  });
  if (response.status === 401 || response.status === 403) {
    throw new Error("iCloud did not accept that Apple ID and password. Use an app-specific password, not your normal one.");
  }
  if (response.status !== 207) throw new Error(`iCloud answered ${response.status}. Try again in a minute.`);
  await saveRow(admin, {
    service: "apple",
    account: id,
    access_token_enc: encrypt(`${id}:${pass}`),
    refresh_token_enc: null,
    expires_at: null,
    connected_at: new Date().toISOString(),
    last_error: null
  });
}

/**
 * Checks a Groq API key (it must list Groq's models) and stores it encrypted.
 * A wrong key is never saved.
 */
export async function storeGroqKey(admin: SupabaseClient, key: string) {
  const k = key.trim();
  if (!/^gsk_[A-Za-z0-9]{20,}$/.test(k)) throw new Error("That does not look like a Groq API key (it starts with gsk_).");
  const response = await fetch("https://api.groq.com/openai/v1/models", { headers: { Authorization: `Bearer ${k}` } });
  if (response.status === 401 || response.status === 403) throw new Error("Groq did not accept that key. Copy it again.");
  if (!response.ok) throw new Error(`Groq answered ${response.status}. Try again in a minute.`);
  await saveRow(admin, {
    service: "groq",
    account: `key …${k.slice(-4)}`,
    access_token_enc: encrypt(k),
    refresh_token_enc: null,
    expires_at: null,
    connected_at: new Date().toISOString(),
    last_error: null
  });
}

/**
 * Stores the Apple ID and its normal password for the iCloud web session
 * (Notes, Reminders). Nothing here can check them — that needs the 2FA code
 * on a trusted device — so the home PC's first login is the check, and a
 * failure shows on the connector as its last error.
 */
export async function storeIcloudWebCredentials(admin: SupabaseClient, appleId: string, password: string) {
  const id = appleId.trim();
  if (!id || !password) throw new Error("Enter the Apple ID and its password.");
  if (/^[a-z]{4}-[a-z]{4}-[a-z]{4}-[a-z]{4}$/.test(password.trim())) {
    throw new Error("That is an app-specific password. Notes and Reminders need your normal Apple ID password.");
  }
  await saveRow(admin, {
    service: "icloud",
    account: id,
    access_token_enc: encrypt(JSON.stringify({ id, pw: password })),
    refresh_token_enc: null,
    expires_at: null,
    connected_at: new Date().toISOString(),
    last_error: null
  });
}
