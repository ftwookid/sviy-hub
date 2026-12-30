"use client";

import { FormEvent, useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { GoogleMark } from "@/components/GoogleMark";
import { SetupNotice } from "@/components/SetupNotice";
import { cn } from "@/lib/cn";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

/** What the server's Google sign-in can come back with (`?google=`); fixed, so a URL cannot put words on the page. */
const GOOGLE_ERRORS: Record<string, string> = {
  not_linked: "That Google account is not linked to Sviy Hub. Sign in with your email and password, then link Google in Profile.",
  denied: "Google sign-in was cancelled.",
  expired: "That Google sign-in took too long. Try again.",
  unverified: "That Google account's email is not verified.",
  server: "Google sign-in is not set up on the server.",
  failed: "Google sign-in did not work. Try again."
};

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  // Back from Google: `#gsi=<one-time token>` signs in, `?google=<code>` says why not.
  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    const token = new URLSearchParams(window.location.hash.slice(1)).get("gsi");
    const code = new URLSearchParams(window.location.search).get("google");
    if (!token && !code) return;
    window.history.replaceState(null, "", "/login");
    if (!token) {
      setError(GOOGLE_ERRORS[code ?? ""] ?? GOOGLE_ERRORS.failed);
      return;
    }
    setGoogleBusy(true);
    client.auth.verifyOtp({ token_hash: token, type: "magiclink" }).then(({ error: otpError }) => {
      if (otpError) {
        setGoogleBusy(false);
        setError(GOOGLE_ERRORS.failed);
        return;
      }
      router.replace("/");
    });
  }, [router]);

  // Back-button from Google's page restores this one from cache with the button still busy.
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) setGoogleBusy(false);
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;

    setLoading(true);
    setError("");
    setMessage("");

    if (mode === "signup") {
      const { data, error: signUpError } = await supabase.auth.signUp({ email, password });
      setLoading(false);

      if (signUpError) {
        setError("Could not create that account.");
        return;
      }

      if (!data.session) {
        setMessage("Check your email to finish signing up.");
        return;
      }

      router.replace("/onboarding");
      return;
    }

    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);

    if (signInError) {
      setError("That email and password did not work.");
      return;
    }

    router.replace("/");
  }

  if (!isSupabaseConfigured) return <SetupNotice />;

  return (
    <main className="grid min-h-viewport place-items-center px-4 py-10">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[400px] rounded-xl border border-border bg-surface p-5 shadow-card"
      >
        <div className="flex flex-col items-center text-center">
          <Image src="/Logo v2.png" alt="Sviy Hub" width={128} height={128} className="h-32 w-32 object-contain" priority />
          <p className="mt-2 text-label text-text-secondary">
            {mode === "signup" ? "Create your private account." : "Clients, pets, and expenses, softly organized."}
          </p>
        </div>
        <div className="mt-8 space-y-4">
          <Input
            label="Email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
          <Input
            label="Password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
          {error ? <p className="text-meta text-danger">{error}</p> : null}
          {message ? <p className="text-meta text-success">{message}</p> : null}
          <Button className="w-full" type="submit" disabled={loading || googleBusy}>
            {loading ? (mode === "signup" ? "Creating account..." : "Signing in...") : mode === "signup" ? "Create account" : "Sign in"}
          </Button>
          {/* Existing accounts only: Google signs in an account that was linked in
              Profile, and turns any other Google account away. Never a signup. */}
          {mode === "signin" ? (
            <a
              href="/api/google/signin"
              aria-disabled={googleBusy || undefined}
              onClick={(event) => {
                if (googleBusy) event.preventDefault();
                else setGoogleBusy(true);
              }}
              className={cn(
                "focus-ring inline-flex min-h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-border bg-surface px-4 text-label font-medium text-text-primary transition-colors duration-200 ease-out hover:bg-subtle active:opacity-[0.72]",
                googleBusy && "pointer-events-none opacity-60"
              )}
            >
              <GoogleMark size={18} />
              {googleBusy ? "Signing in with Google..." : "Continue with Google"}
            </a>
          ) : null}
          <button
            className="w-full rounded-xl px-3 py-2 text-body font-medium text-text-secondary transition hover:bg-subtle"
            type="button"
            onClick={() => {
              setMode((current) => (current === "signin" ? "signup" : "signin"));
              setError("");
              setMessage("");
            }}
          >
            {mode === "signup" ? "Already have an account? Sign in" : "Need an account? Sign up"}
          </button>
        </div>
      </form>
    </main>
  );
}
