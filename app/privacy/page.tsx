import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "Privacy Policy",
  robots: { index: false, follow: false }
};

/**
 * Public privacy policy. Google's OAuth consent screen needs a reachable
 * privacy policy URL (and a homepage) before the app can leave "Testing";
 * in Testing, Google refresh tokens die after 7 days. Ivan (Dec 23, 2026):
 * a formality only — say as little as possible about the app or its data,
 * and keep it out of search engines.
 */
export default function PrivacyPage() {
  const text = "mt-3 text-list leading-relaxed text-text-secondary";

  return (
    <main className="min-h-viewport px-4 py-8">
      <article className="mx-auto max-w-[640px] rounded-[20px] border border-border bg-surface p-6 shadow-card">
        <h1 className="text-display-sm font-semibold leading-tight text-text-primary">Privacy Policy</h1>
        <p className="mt-1 text-list text-text-tertiary">Last updated December 23, 2026</p>

        <p className={text}>
          This is a private application available only to invited users.
        </p>
        <p className={text}>
          Information received through Google sign-in is used only to provide the features the
          user requests. It is not sold, shared with third parties, or used for advertising.
        </p>
        <p className={text}>
          Use and transfer of information received from Google APIs adheres to the{" "}
          <a
            className="underline"
            href="https://developers.google.com/terms/api-services-user-data-policy"
          >
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>
        <p className={text}>
          Access can be revoked at any time at{" "}
          <a className="underline" href="https://myaccount.google.com/permissions">
            myaccount.google.com/permissions
          </a>
          .
        </p>
      </article>
    </main>
  );
}
