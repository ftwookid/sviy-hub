"use client";

import { useEffect, useState } from "react";
import { CalendarDays, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { afterConnectUrl } from "@/lib/connectDone";

/**
 * Connecting iCloud for the family bot. Apple has no sign-in button for other
 * apps, so the owner makes an app-specific password and types it here — on the
 * platform, over HTTPS, never into a chat. It is checked against iCloud before
 * anything is saved, and saved encrypted.
 */
export default function ConnectApplePage() {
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
        body: JSON.stringify({ t: token, appleId, password })
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(body.error || "Could not connect.");
      window.location.href = await afterConnectUrl("apple", "Apple iCloud");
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
            <CalendarDays size={20} strokeWidth={1.7} />
          </span>
          <div>
            <h1 className="text-display-sm font-semibold leading-tight text-text-primary">Connect iCloud</h1>
            <p className="text-list text-text-secondary">So the family bot can read and add calendar events</p>
          </div>
        </div>

        <form onSubmit={submit} className="overflow-hidden rounded-[20px] border border-border bg-surface shadow-card">
          <ol className="space-y-2 p-4 text-list text-text-secondary">
            <li>
              1. Open{" "}
              <a
                href="https://account.apple.com/account/manage"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-text-primary underline"
              >
                account.apple.com <ExternalLink size={12} strokeWidth={1.8} />
              </a>{" "}
              and sign in with the Apple ID that owns the family calendar.
            </li>
            <li>2. Sign-In and Security → App-Specific Passwords → add one named “Sviy Hub”.</li>
            <li>3. Copy the password it shows (xxxx-xxxx-xxxx-xxxx) and paste it below.</li>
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
                App-specific password
              </span>
              <input
                className={field}
                type="password"
                autoComplete="off"
                placeholder="xxxx-xxxx-xxxx-xxxx"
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
              {busy ? "Checking with iCloud..." : "Connect"}
            </Button>
            <p className="text-meta text-text-tertiary">
              Checked with iCloud first, then stored encrypted. Remove it any time in Profile → Bot connectors, or
              revoke the password at account.apple.com.
            </p>
          </div>
        </form>
      </div>
    </main>
  );
}
