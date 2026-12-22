// Host-only cookie healing (COT-383).
//
// With COOKIE_DOMAIN set, khaos-id only ever writes domain-wide cookies. A
// host-only cookie of the same name is therefore always a leftover, and it can
// shadow a fresh login. The server cannot see a cookie's scope, so any sign of
// trouble expires the host-only variant; the domain-wide one stays untouched.

import { SESSION_DEADLINE_COOKIE } from "@/lib/session-deadline";

// Same key derivation as supabase-js; whole or chunked (.0, .1, …).
function isSessionCookie(name: string): boolean {
  const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split(".")[0];
  return name.replace(/\.\d+$/, "") === `sb-${ref}-auth-token`;
}

// Takes the raw Cookie header: Next's cookie store collapses duplicate names.
export function staleHostOnlyExpiries(
  cookieHeader: string | null,
  valid: { session: boolean; deadline: boolean },
): string[] {
  if (!process.env.COOKIE_DOMAIN) return [];

  const names = (cookieHeader ?? "").split(/; */).map((pair) => pair.split("=", 1)[0]);
  const stale = (group: string[], isValid: boolean) => {
    const unique = [...new Set(group)];
    return isValid && unique.length === group.length ? [] : unique;
  };

  return [
    ...stale(names.filter(isSessionCookie), valid.session),
    ...stale(names.filter((name) => name === SESSION_DEADLINE_COOKIE), valid.deadline),
  ].map((name) => `${name}=; Path=/; Max-Age=0; SameSite=lax`);
}
