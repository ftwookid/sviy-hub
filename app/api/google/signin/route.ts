import { NextResponse } from "next/server";
import { googleSignInConfigured, setSignInCookie, startSignIn } from "@/lib/googleSignIn";

/** The login page's "Continue with Google": straight on to Google's account chooser. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!googleSignInConfigured()) return NextResponse.redirect(new URL("/login?google=server", url.origin));
  const { url: consent, secret } = startSignIn(url.origin, "login");
  return setSignInCookie(NextResponse.redirect(consent), secret, url.protocol === "https:");
}
