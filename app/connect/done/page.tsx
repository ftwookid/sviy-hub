import type { Metadata } from "next";
import { CircleAlert, CircleCheck } from "lucide-react";
import { findConnector } from "@/lib/agentConnectors";

export const metadata: Metadata = {
  title: "Sviy Hub",
  robots: { index: false, follow: false }
};

const REASONS: Record<string, string> = {
  denied: "Access was not granted.",
  expired: "That link expired.",
  invalid: "That link is not valid or has expired.",
  server: "The server is not set up for this yet.",
  failed: "The connection did not finish."
};

/**
 * Where a link the bot sent ends, after the provider's consent. Public: the
 * person has just signed in to Google (or Supabase) and should not have to sign
 * in to the app as well. It shows only the service's name and a fixed outcome;
 * nothing from the URL is shown as text, so it cannot be made to say anything.
 */
export default function ConnectDonePage({ searchParams }: { searchParams: { service?: string; status?: string; reason?: string } }) {
  const name = findConnector(String(searchParams.service ?? ""))?.name ?? null;
  const ok = searchParams.status === "connected";
  const reason = REASONS[String(searchParams.reason ?? "")] ?? REASONS.failed;

  return (
    <main className="grid min-h-viewport place-items-center px-4 py-10">
      <section className="w-full max-w-[400px] rounded-[20px] border border-border bg-surface p-6 text-center shadow-card">
        <span
          className={
            ok
              ? "mx-auto grid h-14 w-14 place-items-center rounded-full bg-success-soft text-success"
              : "mx-auto grid h-14 w-14 place-items-center rounded-full bg-danger-soft text-danger"
          }
        >
          {ok ? <CircleCheck size={28} strokeWidth={1.7} /> : <CircleAlert size={28} strokeWidth={1.7} />}
        </span>
        <h1 className="mt-4 text-display-sm font-semibold leading-tight text-text-primary">
          {ok ? `${name ?? "Service"} connected` : `${name ?? "The service"} did not connect`}
        </h1>
        <p className="mt-2 text-label text-text-secondary">
          {ok ? "The bot can use it now." : `${reason} Ask the bot for a new link.`}
        </p>
        <p className="mt-5 border-t border-border pt-4 text-list text-text-tertiary">
          You can close this page and go back to Telegram.
        </p>
      </section>
    </main>
  );
}
