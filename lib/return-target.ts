// Where /login may send people afterwards (COT-384). Anything not on this
// list, or not a path of our own, is refused: an open redirect on a login
// page is a phishing tool.

// Siblings that send people here. Exact hosts only, never a suffix match.
const SIBLING_HOSTS = ["khaos-pluto.cotoaga.ai", "khaos-mouseion.cotoaga.ai"];

function safeTarget(raw: unknown): string | null {
  // Browsers fold backslashes into slashes and drop tabs and newlines.
  if (typeof raw !== "string" || /[\\\s\x00-\x1f]/.test(raw)) return null;
  try {
    if (raw.startsWith("/")) {
      const own = "https://own.invalid";
      const url = new URL(raw, own);
      // "/.//host" normalises to "//host", which a browser reads as a host.
      if (url.origin !== own || url.pathname.startsWith("//")) return null;
      return url.pathname + url.search + url.hash;
    }
    const url = new URL(raw);
    const allowed =
      url.protocol === "https:" &&
      SIBLING_HOSTS.includes(url.host) &&
      !url.username &&
      !url.password;
    return allowed ? url.href : null;
  } catch {
    return null;
  }
}

// Siblings send `redirect_to`, our own pages send `redirectTo`.
export function returnTarget(redirect_to: unknown, redirectTo: unknown): string | null {
  return safeTarget(redirect_to) ?? safeTarget(redirectTo);
}

// Set on every forward. Whoever is back at /login while it lives was refused
// over there, so they get a page instead of another round.
export const FORWARDED_COOKIE = "khaos_forwarded";

export function forwardedCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/login",
    maxAge: 60,
  };
}
