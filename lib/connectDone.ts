"use client";

import { supabase } from "@/lib/supabase";

/**
 * Where a /connect/<service> form goes once it has saved. Opened from Profile
 * the person is signed in, so back to Profile; opened from a link the bot sent
 * there may be no session, so the public done page (no sign-in in the way).
 */
export async function afterConnectUrl(service: string, name: string) {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
  if (data.session) return `/profile?s=connectors&connector=${encodeURIComponent(name)}&status=connected`;
  return `/connect/done?service=${encodeURIComponent(service)}&status=connected`;
}
