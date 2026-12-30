import { NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/serverAuth";
import { googleSignInConfigured, loadLinkForUser, setSignInCookie, startSignIn, unlink } from "@/lib/googleSignIn";

function failure(caught: unknown) {
  const message = caught instanceof Error ? caught.message : "Something went wrong.";
  const missing = /google_sign_in_links|PGRST205|42P01/.test(message);
  return NextResponse.json(
    { error: missing ? "Run supabase/google-sign-in-schema.sql first." : message },
    { status: 500 }
  );
}

/** Is the caller's account linked to a Google account, and which. */
export async function GET(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  try {
    const link = await loadLinkForUser(auth.caller.admin, auth.caller.userId);
    return NextResponse.json({
      configured: googleSignInConfigured(),
      linked: Boolean(link),
      email: link?.google_email ?? null,
      linkedAt: link?.linked_at ?? null
    });
  } catch (caught) {
    return failure(caught);
  }
}

/** Starts linking: the consent URL for the caller, with the browser-binding cookie. */
export async function POST(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!googleSignInConfigured()) return NextResponse.json({ error: "Google sign-in is not configured." }, { status: 500 });
  const url = new URL(request.url);
  const { url: consent, secret } = startSignIn(url.origin, "link", auth.caller.userId);
  return setSignInCookie(NextResponse.json({ url: consent }), secret, url.protocol === "https:");
}

/** Unlinks: Continue with Google stops working for the caller; the password still does. */
export async function DELETE(request: Request) {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  try {
    await unlink(auth.caller.admin, auth.caller.userId);
    return NextResponse.json({ ok: true });
  } catch (caught) {
    return failure(caught);
  }
}
