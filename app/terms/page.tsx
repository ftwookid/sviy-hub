import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "Terms of Service",
  robots: { index: false, follow: false }
};

/**
 * Public terms page for Google's OAuth Branding form (Ivan, Dec 23, 2026:
 * a formality, say as little as possible about the app).
 */
export default function TermsPage() {
  const text = "mt-3 text-list leading-relaxed text-text-secondary";

  return (
    <main className="min-h-viewport px-4 py-8">
      <article className="mx-auto max-w-[640px] rounded-[20px] border border-border bg-surface p-6 shadow-card">
        <h1 className="text-display-sm font-semibold leading-tight text-text-primary">Terms of Service</h1>
        <p className="mt-1 text-list text-text-tertiary">Last updated December 23, 2026</p>

        <p className={text}>
          This is a private application available only to invited users. Access may be granted or
          removed by the owners at any time.
        </p>
        <p className={text}>
          The application is provided as is, without warranties of any kind. Use is subject to the{" "}
          <a className="underline" href="/privacy">
            Privacy Policy
          </a>
          .
        </p>
      </article>
    </main>
  );
}
