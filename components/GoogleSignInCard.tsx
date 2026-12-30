"use client";

import { useCallback, useEffect, useState } from "react";
import { GoogleMark } from "@/components/GoogleMark";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { authedFetch } from "@/lib/apiClient";
import { cn } from "@/lib/cn";

export type GoogleSignInStatus = { configured: boolean; linked: boolean; email: string | null; linkedAt: string | null };

/** What linking can come back with (`?google=`); fixed text, never words from the URL. */
const OUTCOMES: Record<string, { text: string; ok: boolean }> = {
  linked: { text: "Google linked. Continue with Google now signs you in.", ok: true },
  taken: { text: "That Google account is already linked to another Sviy Hub account.", ok: false },
  denied: { text: "Google did not give access.", ok: false },
  expired: { text: "That took too long. Try again.", ok: false },
  unverified: { text: "That Google account's email is not verified.", ok: false },
  server: { text: "Google sign-in is not set up on the server.", ok: false },
  failed: { text: "Linking did not work. Try again.", ok: false }
};

/**
 * Sign in with Google, for this account. Linking ties one Google account (by
 * its stable id) to the signed-in user; from then on the login page's
 * "Continue with Google" opens the app as them. Google never makes an account.
 */
export function GoogleSignInCard() {
  const [status, setStatus] = useState<GoogleSignInStatus | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    try {
      setStatus(await authedFetch<GoogleSignInStatus>("/api/google/signin/link"));
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load.");
    }
  }, []);

  useEffect(() => {
    load();
    const params = new URLSearchParams(window.location.search);
    const outcome = params.get("google");
    if (outcome) {
      setNote(OUTCOMES[outcome] ?? OUTCOMES.failed);
      window.history.replaceState(null, "", "/profile?s=google");
    }
  }, [load]);

  async function link() {
    setBusy(true);
    setError("");
    setNote(null);
    try {
      const { url } = await authedFetch<{ url: string }>("/api/google/signin/link", { method: "POST" });
      window.location.href = url;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not start.");
      setBusy(false);
    }
  }

  async function unlink() {
    setBusy(true);
    setError("");
    try {
      await authedFetch("/api/google/signin/link", { method: "DELETE" });
      setConfirming(false);
      setNote(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not unlink.");
    } finally {
      setBusy(false);
    }
  }

  const linked = Boolean(status?.linked);

  return (
    <section className="rounded-[20px] border border-border bg-surface shadow-card">
      <div className="flex min-h-16 items-center gap-3 px-3.5 py-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-subtle">
          <GoogleMark size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-label font-medium text-text-primary">Google account</div>
          {status === null ? (
            <span className="mt-1 block h-3 w-32 animate-pulse rounded bg-subtle" />
          ) : (
            <div className={cn("truncate text-list", linked ? "text-success" : "text-text-secondary")}>
              {linked ? status.email ?? "Linked" : "Not linked"}
            </div>
          )}
        </div>
        {status ? (
          linked ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirming(true)}
              className="focus-ring min-h-11 shrink-0 rounded-full border border-border px-4 text-body font-medium text-text-secondary transition-colors duration-200 ease-out hover:bg-subtle active:opacity-[0.72] disabled:opacity-50"
            >
              Unlink
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || !status.configured}
              onClick={link}
              className="focus-ring min-h-11 shrink-0 rounded-full bg-text-primary px-4 text-body font-medium text-surface transition-colors duration-200 ease-out active:opacity-[0.72] disabled:opacity-50"
            >
              {busy ? "Opening..." : "Link"}
            </button>
          )
        ) : null}
      </div>
      {note ? (
        <p className={cn("border-t border-border px-3.5 py-2.5 text-list", note.ok ? "text-success" : "text-danger")}>{note.text}</p>
      ) : null}
      {error ? <p className="border-t border-border px-3.5 py-2.5 text-list text-danger">{error}</p> : null}
      <p className="border-t border-border px-3.5 py-3 text-meta text-text-tertiary">
        {linked
          ? "Continue with Google on the sign-in page opens Sviy Hub as you. Email and password still work."
          : "Link once, then sign in with Continue with Google. Only a linked Google account gets in; it never creates an account."}
      </p>
      {confirming ? (
        <ConfirmDialog
          title="Unlink Google?"
          description={`Continue with Google will stop signing you in${status?.email ? ` as ${status.email}` : ""}. Your email and password still work.`}
          confirmLabel="Unlink"
          busy={busy}
          error={error || undefined}
          onConfirm={unlink}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </section>
  );
}
