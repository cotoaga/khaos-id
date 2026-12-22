import { createServerClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_DEADLINE_COOKIE, safeVerifySessionDeadline } from "@/lib/session-deadline";
import { staleHostOnlyExpiries } from "@/lib/stale-cookies";

const PROTECTED_PREFIXES = ["/account", "/invites", "/review"];
// /logout already tears the session down itself; don't race it into a
// different redirect target.
const DEADLINE_EXEMPT_PATHS = ["/logout"];

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  // Read before Supabase runs: setAll rewrites this header without duplicates.
  const cookieHeader = request.headers.get("cookie");

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          const domain = process.env.COOKIE_DOMAIN;
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, domain ? { ...options, domain } : options),
          );
        },
      },
    },
  );

  let user: User | null = null;
  try {
    ({
      data: { user },
    } = await supabase.auth.getUser());
  } catch {
    // An undecodable session cookie throws instead of returning an error.
  }

  const deadline = await safeVerifySessionDeadline(
    request.cookies.get(SESSION_DEADLINE_COOKIE)?.value,
  );

  // Appended last and by hand: response.cookies holds one entry per name, and
  // any later cookies.set() would drop these.
  const finish = (target: NextResponse) => {
    if (target !== response) {
      response.headers
        .getSetCookie()
        .forEach((cookie) => target.headers.append("set-cookie", cookie));
    }
    staleHostOnlyExpiries(cookieHeader, {
      session: user !== null,
      deadline: deadline !== null,
    }).forEach((cookie) => target.headers.append("set-cookie", cookie));
    return target;
  };

  const { pathname } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix + "/"),
  );

  if (isProtected && !user) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("redirectTo", pathname);
    return finish(NextResponse.redirect(url));
  }

  if (user && !deadline && !DEADLINE_EXEMPT_PATHS.includes(pathname)) {
    // This device only: the default scope ends the sessions on every device.
    await supabase.auth.signOut({ scope: "local" });
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("expired", "1");
    return finish(NextResponse.redirect(url));
  }

  return finish(response);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
