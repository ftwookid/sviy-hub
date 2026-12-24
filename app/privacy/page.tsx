import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy · Sviy Hub"
};

/**
 * Public privacy policy. Google's OAuth consent screen needs a reachable
 * privacy policy URL (and a homepage) before the app can leave "Testing";
 * in Testing, Google refresh tokens die after 7 days. Keep it public: no
 * sign-in, no client code.
 */
export default function PrivacyPage() {
  const section = "mt-6 text-label font-semibold text-text-primary";
  const text = "mt-2 text-list leading-relaxed text-text-secondary";

  return (
    <main className="min-h-viewport px-4 py-8">
      <article className="mx-auto max-w-[640px] rounded-[20px] border border-border bg-surface p-6 shadow-card">
        <h1 className="text-display-sm font-semibold leading-tight text-text-primary">Privacy Policy</h1>
        <p className="mt-1 text-list text-text-tertiary">Sviy Hub · last updated December 23, 2026</p>

        <p className={text}>
          Sviy Hub is a private app used by one family to run their household and their small
          pet-care business, together with the family&apos;s own assistant bot. It is not offered to
          the public; only invited family members can sign in.
        </p>

        <h2 className={section}>What data we use</h2>
        <p className={text}>
          When a family member connects a Google account, the app receives only the access that
          person approves on Google&apos;s consent screen (for example reading Gmail, managing
          Calendar events, or storing files in Google Drive). This data is used only to carry out
          tasks that the same family member asks for: finding receipts, filing documents, adding
          events, and similar household tasks.
        </p>

        <h2 className={section}>How it is stored</h2>
        <p className={text}>
          Access tokens are stored encrypted (AES-256-GCM) and are readable only by the app&apos;s
          server and the family&apos;s assistant. Records the family creates are kept in the
          app&apos;s private database.
        </p>

        <h2 className={section}>Sharing</h2>
        <p className={text}>
          We do not sell, rent or share Google user data with anyone, do not use it for
          advertising, and do not use it to train AI models. Data is transferred only as needed to
          perform a task the user requested.
        </p>
        <p className={text}>
          Sviy Hub&apos;s use and transfer of information received from Google APIs adheres to the{" "}
          <a
            className="underline"
            href="https://developers.google.com/terms/api-services-user-data-policy"
          >
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>

        <h2 className={section}>Your control</h2>
        <p className={text}>
          A connected account can be disconnected at any time in the app (Profile → Bot connectors)
          or at{" "}
          <a className="underline" href="https://myaccount.google.com/permissions">
            myaccount.google.com/permissions
          </a>
          . On request, the stored tokens and related data are deleted.
        </p>
      </article>
    </main>
  );
}
