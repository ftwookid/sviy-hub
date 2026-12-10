"use client";

import { useCallback, useEffect, useState } from "react";
import { Plug } from "lucide-react";
import { authedFetch } from "@/lib/apiClient";
import { cn } from "@/lib/cn";

type Connector = {
  service: string;
  name: string;
  detail: string;
  kind: "google" | "dcr" | "token";
  connected: boolean;
  account: string | null;
  connectedAt: string | null;
  lastUsedAt: string | null;
  lastError: string | null;
};

function when(value: string | null) {
  if (!value) return null;
  return new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/**
 * What the family bot can reach. It uses only these — not the connectors of
 * anybody's Claude account — so this list is the whole of its access, and
 * Disconnect cuts it off from a service on its next message.
 */
export function ConnectorsCard({ isAdmin }: { isAdmin: boolean }) {
  const [items, setItems] = useState<Connector[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    try {
      const body = await authedFetch<{ connectors: Connector[] }>("/api/connectors");
      setItems(body.connectors);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load connectors.");
      setItems([]);
    }
  }, []);

  useEffect(() => {
    load();
    // Coming back from a provider's consent page.
    const params = new URLSearchParams(window.location.search);
    const status = params.get("status");
    if (status) {
      setNote(
        status === "connected"
          ? `${params.get("connector") ?? "Connector"} connected.`
          : params.get("message") ?? "Could not connect."
      );
      window.history.replaceState(null, "", window.location.pathname + "#connectors");
    }
  }, [load]);

  async function connect(service: string) {
    setBusy(service);
    setError("");
    try {
      const { url } = await authedFetch<{ url: string }>(`/api/connectors/${service}/connect`, { method: "POST" });
      window.location.href = url;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not start.");
      setBusy(null);
    }
  }

  async function disconnect(service: string) {
    setBusy(service);
    setError("");
    try {
      await authedFetch(`/api/connectors/${service}`, { method: "DELETE" });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not disconnect.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section id="connectors" className="rounded-[20px] border border-border bg-surface shadow-card">
      <div className="flex items-center gap-2 px-3.5 pb-2 pt-3.5">
        <Plug size={17} strokeWidth={1.6} className="text-text-secondary" />
        <h2 className="text-subhead font-semibold text-text-primary">Bot connectors</h2>
      </div>
      {note ? <p className="px-3.5 pb-2 text-list text-text-secondary">{note}</p> : null}
      {error ? <p className="px-3.5 pb-2 text-list text-danger">{error}</p> : null}

      {items === null ? (
        <div className="mx-3.5 mb-3.5 h-[132px] animate-pulse rounded-xl bg-subtle" />
      ) : (
        <ul>
          {items.map((item) => {
            const sub = item.connected
              ? [item.account, item.lastUsedAt ? `used ${when(item.lastUsedAt)}` : `since ${when(item.connectedAt)}`]
                  .filter(Boolean)
                  .join(" · ")
              : item.detail;
            return (
              <li key={item.service} className="flex min-h-14 items-center gap-3 border-t border-border px-3.5 py-2">
                <span
                  aria-hidden
                  className={cn("h-2 w-2 shrink-0 rounded-full", item.connected ? "bg-success" : "bg-border")}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-label font-medium text-text-primary">{item.name}</div>
                  <div className="truncate text-meta text-text-tertiary">
                    {item.lastError && item.connected ? <span className="text-danger">{item.lastError}</span> : sub}
                  </div>
                </div>
                {isAdmin && item.kind !== "token" && !item.connected ? (
                  <button
                    type="button"
                    disabled={busy === item.service}
                    onClick={() => connect(item.service)}
                    className="min-h-11 shrink-0 rounded-full bg-text-primary px-4 text-body font-medium text-surface transition-colors duration-200 ease-out disabled:opacity-50"
                  >
                    Connect
                  </button>
                ) : null}
                {isAdmin && item.connected ? (
                  <button
                    type="button"
                    disabled={busy === item.service}
                    onClick={() => disconnect(item.service)}
                    className="min-h-11 shrink-0 rounded-full border border-border px-4 text-body font-medium text-text-secondary transition-colors duration-200 ease-out disabled:opacity-50"
                  >
                    Disconnect
                  </button>
                ) : null}
                {!item.connected && item.kind === "token" ? (
                  <span className="shrink-0 text-meta text-text-tertiary">set up by the bot</span>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
