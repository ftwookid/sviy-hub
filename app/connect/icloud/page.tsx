"use client";

import { useEffect, useState } from "react";
import { NotebookPen } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { afterConnectUrl } from "@/lib/connectDone";

/**
 * Connecting Apple Notes and Reminders for the family bot. They live in
 * CloudKit, which takes only the normal Apple ID password plus a 2FA code —
 * no app-specific password. The password is typed here, over HTTPS, never into
 * a chat, and stored encrypted; the home PC does the login, and the 2FA code
 * that then appears on the owner's iPhone is sent to the bot.
 */
export default function ConnectIcloudPage() {
  const [token, setToken] = useState("");
  const [appleId, setAppleId] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get("t") ?? "");
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/connectors/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ service: "icloud", t: token, appleId, password })
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(body.error || "Could not connect.");
      window.location.href = await afterConnectUrl("icloud", "iCloud Notes & Reminders");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not connect.");
      setBusy(false);
    }
  }

  const field =
    "focus-ring mt-1 h-11 w-full rounded-xl border border-border bg-subtle px-3 text-label text-text-primary placeholder:text-text-tertiary";

  return (
    <main className="min-h-viewport px-4 py-8">
      <div className="mx-auto max-w-[440px]">
        <div className="mb-5 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-[14px] bg-accent-soft text-text-primary">
            <NotebookPen size={20} strokeWidth={1.7} />
          </span>
          <div>
            <h1 className="text-display-sm font-semibold leading-tight text-text-primary">Notes & Reminders</h1>
            <p className="text-list text-text-secondary">So the family bot can read and add notes and reminders</p>
          </div>
        </div>

        <form onSubmit={submit} className="overflow-hidden rounded-[20px] border border-border bg-surface shadow-card">
          <ol className="space-y-2 p-4 text-list text-text-secondary">
            <li>1. Enter your Apple ID and its normal password — the one you sign in to iCloud with.</li>
            <li>2. Tap Connect, then tell the bot in Telegram.</li>
            <li>3. Your iPhone will show a 6-digit code. Send that code to the bot.</li>
          </ol>

          <div className="space-y-3 border-t border-border p-4">
            <label className="block">
              <span className="text-micro font-medium uppercase tracking-[0.05em] text-text-tertiary">Apple ID</span>
              <input
                className={field}
                type="email"
                autoComplete="username"
                placeholder="name@icloud.com"
                value={appleId}
                onChange={(e) => setAppleId(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="text-micro font-medium uppercase tracking-[0.05em] text-text-tertiary">
                Apple ID password
              </span>
              <input
                className={field}
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {error ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-list text-danger">{error}</p> : null}
            {!token ? (
              <p className="rounded-xl bg-warning-soft px-3 py-2 text-list text-warning">
                This page needs the link the bot sent. Ask it for a new one.
              </p>
            ) : null}
            <Button type="submit" variant="primary" className="w-full" disabled={busy || !token || !appleId || !password}>
              {busy ? "Saving..." : "Connect"}
            </Button>
            <p className="text-meta text-text-tertiary">
              Stored encrypted and used only to sign the home PC in to iCloud. Remove it any time in Profile → Bot
              connectors, or by changing your Apple ID password.
            </p>
          </div>
        </form>
      </div>
    </main>
  );
}
