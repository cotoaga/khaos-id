import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ROOT_EMAIL } from "@/lib/root";

const getUser = vi.fn();
const signOut = vi.fn();

// The cookie-scope suite below flips this: a mocked client never touches
// cookies, so it cannot see a dead one shadowing a fresh one (COT-383).
let useRealClient = false;

vi.mock("@supabase/ssr", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@supabase/ssr")>();
  return {
    createServerClient: (...args: Parameters<typeof actual.createServerClient>) =>
      useRealClient
        ? actual.createServerClient(...args)
        : { auth: { getUser, signOut } },
  };
});

const { middleware } = await import("@/middleware");
const { mintSessionDeadline, SESSION_DEADLINE_COOKIE } = await import(
  "@/lib/session-deadline"
);
const { FORWARDED_COOKIE } = await import("@/lib/return-target");
const { mintVisit, readVisit, VISITOR_COOKIE } = await import("@/lib/visitor");

function request(pathname: string, cookies: Record<string, string> = {}) {
  const cookieHeader = Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
  return new NextRequest(new URL(pathname, "https://id.cotoaga.ai"), {
    headers: cookieHeader ? { cookie: cookieHeader } : {},
  });
}

beforeEach(() => {
  getUser.mockReset();
  signOut.mockReset();
  process.env.SESSION_DEADLINE_SECRET = "test-secret-do-not-use-in-prod";
});

describe("middleware", () => {
  it("redirects unauthenticated /account to /login", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const res = await middleware(request("/account"));
    expect(res.headers.get("location")).toBe("https://id.cotoaga.ai/login?redirectTo=%2Faccount");
    expect(signOut).not.toHaveBeenCalled();
  });

  it("passes through an authenticated request with a valid deadline cookie", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    const { token } = await mintSessionDeadline("1d");
    const res = await middleware(
      request("/account", { [SESSION_DEADLINE_COOKIE]: token }),
    );
    expect(signOut).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBeNull();
  });

  it("signs out and redirects to /login?expired=1 when the deadline cookie is missing", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    const res = await middleware(request("/account"));
    expect(signOut).toHaveBeenCalledOnce();
    expect(res.headers.get("location")).toBe("https://id.cotoaga.ai/login?expired=1&redirectTo=%2Faccount");
  });

  it("signs out and redirects when the deadline cookie is tampered", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    const { token } = await mintSessionDeadline("1d");
    const res = await middleware(
      request("/account", { [SESSION_DEADLINE_COOKIE]: `${token}x` }),
    );
    expect(signOut).toHaveBeenCalledOnce();
    expect(res.headers.get("location")).toBe("https://id.cotoaga.ai/login?expired=1&redirectTo=%2Faccount");
  });

  it("signs out and redirects when the deadline has passed", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    const twoHoursAgo = Math.floor(Date.now() / 1000) - 7200;
    const { token } = await mintSessionDeadline("1h", twoHoursAgo);
    const res = await middleware(
      request("/account", { [SESSION_DEADLINE_COOKIE]: token }),
    );
    expect(signOut).toHaveBeenCalledOnce();
    expect(res.headers.get("location")).toBe("https://id.cotoaga.ai/login?expired=1&redirectTo=%2Faccount");
  });

  it("does not enforce the deadline on /logout", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    await middleware(request("/logout"));
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe("middleware return trip from /login", () => {
  const PLUTO = "https://khaos-pluto.cotoaga.ai/systems?tab=1";
  const login = (target: string, param = "redirect_to") =>
    `/login?${param}=${encodeURIComponent(target)}`;

  async function signedIn(extra: Record<string, string> = {}) {
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    const { token } = await mintSessionDeadline("1d");
    return { [SESSION_DEADLINE_COOKIE]: token, ...extra };
  }

  it("forwards a signed-in person to an allowed sibling", async () => {
    const res = await middleware(request(login(PLUTO), await signedIn()));
    expect(res.headers.get("location")).toBe(PLUTO);
  });

  it("forwards to an own page, and to the landing page without a target", async () => {
    const cookies = await signedIn();
    const own = await middleware(request(login("/invites", "redirectTo"), cookies));
    expect(own.headers.get("location")).toBe("https://id.cotoaga.ai/invites");
    const plain = await middleware(request("/login", cookies));
    expect(plain.headers.get("location")).toBe("https://id.cotoaga.ai/khaos");
    getUser.mockResolvedValue({ data: { user: { email: ROOT_EMAIL } } });
    const root = await middleware(request("/login", cookies));
    expect(root.headers.get("location")).toBe("https://id.cotoaga.ai/admin/users");
  });

  it.each([
    "https://evil.example",
    "//evil.example",
    "https://id.cotoaga.ai.evil.example",
    "javascript:alert(1)",
    "/\\evil.example",
    "\\\\evil.example",
    "/.//evil.example",
  ])("lands on our own page for %j", async (hostile) => {
    for (const param of ["redirect_to", "redirectTo"]) {
      const res = await middleware(request(login(hostile, param), await signedIn()));
      expect(res.headers.get("location")).toBe("https://id.cotoaga.ai/khaos");
    }
  });

  it("shows a page on the second arrival instead of looping", async () => {
    const cookies = await signedIn();
    const first = await middleware(request(login(PLUTO), cookies));
    const marker = first.cookies.get(FORWARDED_COOKIE);
    expect(marker).toMatchObject({ httpOnly: true, path: "/login", maxAge: 60 });

    // A refusing sibling may come back with a different address of its own.
    const second = await middleware(
      request(login("https://khaos-pluto.cotoaga.ai/other"), {
        ...cookies,
        [FORWARDED_COOKIE]: marker!.value,
      }),
    );
    expect(second.headers.get("location")).toBeNull();
  });

  it("does not forward without a session, or with an expired deadline", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const anonymous = await middleware(request(login(PLUTO)));
    expect(anonymous.headers.get("location")).toBeNull();

    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    const expired = await middleware(request(login(PLUTO)));
    const url = new URL(expired.headers.get("location")!);
    expect(url.origin + url.pathname).toBe("https://id.cotoaga.ai/login");
    expect(url.searchParams.get("expired")).toBe("1");
    expect(url.searchParams.get("redirect_to")).toBe(PLUTO);
  });

  it("leaves the login form's POST and error pages alone", async () => {
    const cookies = await signedIn();
    const get = request(login(PLUTO), cookies);
    const post = await middleware(new NextRequest(get.url, { method: "POST", headers: get.headers }));
    expect(post.headers.get("location")).toBeNull();
    const error = await middleware(request("/login?error=nope", cookies));
    expect(error.headers.get("location")).toBeNull();
  });

  it("keeps the query of a protected page inside redirectTo", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const res = await middleware(request("/review?token=abc"));
    expect(res.headers.get("location")).toBe(
      "https://id.cotoaga.ai/login?redirectTo=%2Freview%3Ftoken%3Dabc",
    );
  });

  it("keeps a protected page as the target when the deadline has passed", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    const res = await middleware(request("/review?token=abc"));
    expect(res.headers.get("location")).toBe(
      "https://id.cotoaga.ai/login?expired=1&redirectTo=%2Freview%3Ftoken%3Dabc",
    );
  });
});

describe("middleware visitor hour", () => {
  const visit = async (minutesAgo: number) => ({
    [VISITOR_COOKIE]: await mintVisit(Math.floor(Date.now() / 1000) - minutesAgo * 60),
  });

  beforeEach(() => {
    getUser.mockResolvedValue({ data: { user: null } });
  });

  it.each(["/khaos", "/", "/request"])("renews a visit after 59 idle minutes on %s", async (path) => {
    const cookies = await visit(59);
    const res = await middleware(request(path, cookies));
    expect(res.headers.get("location")).toBeNull();
    const renewed = res.cookies.get(VISITOR_COOKIE)!;
    expect(renewed.value).not.toBe(cookies[VISITOR_COOKIE]);
    expect(await readVisit(renewed.value)).toBe("live");
    expect(renewed).toMatchObject({ httpOnly: true, path: "/" });
    expect(renewed.domain).toBeUndefined();
  });

  it("sends a visitor back to the front door after 61 idle minutes, and says so", async () => {
    const res = await middleware(request("/khaos", await visit(61)));
    expect(res.headers.get("location")).toBe("https://id.cotoaga.ai/?away=1#enter");
    expect(res.headers.getSetCookie()).toEqual([
      expect.stringMatching(new RegExp(`^${VISITOR_COOKIE}=;.*1970`)),
    ]);
  });

  it("sends anyone without a visit to the front door, without the notice", async () => {
    const none = await middleware(request("/khaos"));
    expect(none.headers.get("location")).toBe("https://id.cotoaga.ai/");
    const forged = await middleware(request("/khaos", { [VISITOR_COOKIE]: "forged" }));
    expect(forged.headers.get("location")).toBe("https://id.cotoaga.ai/");
  });

  it("does not open protected pages to a visitor", async () => {
    const res = await middleware(request("/account", await visit(1)));
    expect(res.headers.get("location")).toBe("https://id.cotoaga.ai/login?redirectTo=%2Faccount");
  });

  it("ends the visit once the person is signed in, and never renews it", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    const { token } = await mintSessionDeadline("1d");
    const res = await middleware(
      request("/khaos", { [SESSION_DEADLINE_COOKIE]: token, ...(await visit(1)) }),
    );
    expect(res.headers.get("location")).toBeNull();
    expect(res.cookies.get(VISITOR_COOKIE)?.value).toBe("");
  });
});

describe("middleware cookie scopes (real @supabase/ssr, faked auth server)", () => {
  const SESSION = "sb-testref-auth-token";
  const authCalls: string[] = [];

  function sessionValue(kind: "fresh" | "dead" | "refreshable") {
    const expiresAt = kind === "fresh" ? Math.floor(Date.now() / 1000) + 3600 : 1;
    const session = {
      access_token: `${kind}.access.token`,
      refresh_token: `${kind}-refresh`,
      expires_at: expiresAt,
      expires_in: 3600,
      token_type: "bearer",
      user: { id: "u1" },
    };
    return `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  }

  // Raw header on purpose: a cookie map cannot hold one name twice.
  function send(pathname: string, ...pairs: string[]) {
    return middleware(
      new NextRequest(new URL(pathname, "https://id.cotoaga.ai"), {
        headers: { cookie: pairs.join("; ") },
      }),
    );
  }

  function expired(res: Response, scope: "host-only" | "domain") {
    return res.headers
      .getSetCookie()
      .filter((c) => /max-age=0(;|$)/i.test(c))
      .filter((c) => /domain=/i.test(c) === (scope === "domain"))
      .map((c) => c.split("=", 1)[0]);
  }

  async function validDeadline() {
    const { token } = await mintSessionDeadline("1d");
    return `${SESSION_DEADLINE_COOKIE}=${token}`;
  }

  beforeEach(() => {
    useRealClient = true;
    authCalls.length = 0;
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://testref.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    vi.stubEnv("COOKIE_DOMAIN", ".cotoaga.ai");
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      authCalls.push(url.pathname + url.search);
      if (url.pathname === "/auth/v1/logout") return new Response(null, { status: 204 });
      if (url.search === "?grant_type=refresh_token" && String(init?.body).includes("refreshable-refresh")) {
        return Response.json({
          access_token: "fresh.access.token",
          refresh_token: "next-refresh",
          expires_in: 3600,
          token_type: "bearer",
          user: { id: "u1" },
        });
      }
      const bearer = new Headers(init?.headers).get("authorization");
      if (url.pathname === "/auth/v1/user" && bearer === "Bearer fresh.access.token") {
        return Response.json({ id: "u1" });
      }
      return Response.json(
        { code: "refresh_token_not_found", message: "Invalid Refresh Token" },
        { status: 400 },
      );
    });
  });

  afterEach(() => {
    useRealClient = false;
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([
    ["fresh, then dead", "fresh", "dead"],
    ["dead, then fresh", "dead", "fresh"],
  ] as const)("expires the host-only variant when one name arrives twice: %s", async (_, a, b) => {
    const res = await send(
      "/login",
      `${SESSION}=${sessionValue(a)}`,
      `${SESSION}=${sessionValue(b)}`,
      await validDeadline(),
    );
    expect(expired(res, "host-only")).toEqual([SESSION]);
  });

  it("expires both scopes, as two headers, when a dead cookie arrives alone on /login", async () => {
    const res = await send("/login", `${SESSION}=${sessionValue("dead")}`);
    expect(expired(res, "domain")).toEqual([SESSION]);
    expect(expired(res, "host-only")).toEqual([SESSION]);
    expect(res.headers.getSetCookie()).toHaveLength(2);
  });

  it("expires every chunk of a dead chunked cookie in both scopes", async () => {
    const value = sessionValue("dead");
    const res = await send(
      "/login",
      `${SESSION}.0=${value.slice(0, 40)}`,
      `${SESSION}.1=${value.slice(40)}`,
    );
    expect(expired(res, "domain")).toEqual([`${SESSION}.0`, `${SESSION}.1`]);
    expect(expired(res, "host-only")).toEqual([`${SESSION}.0`, `${SESSION}.1`]);
  });

  it("expires the host-only deadline when it does not verify, without a session", async () => {
    const res = await send("/login", `${SESSION_DEADLINE_COOKIE}=stale`);
    expect(expired(res, "host-only")).toEqual([SESSION_DEADLINE_COOKIE]);
  });

  it("expires the host-only deadline when it arrives twice, even if the last one verifies", async () => {
    const res = await send(
      "/account",
      `${SESSION}=${sessionValue("fresh")}`,
      `${SESSION_DEADLINE_COOKIE}=stale`,
      await validDeadline(),
    );
    expect(res.headers.get("location")).toBeNull();
    expect(expired(res, "host-only")).toEqual([SESSION_DEADLINE_COOKIE]);
  });

  it("expires nothing for one valid cookie and a valid deadline", async () => {
    const res = await send(
      "/account",
      `${SESSION}=${sessionValue("fresh")}`,
      await validDeadline(),
    );
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("sends no extra expiry when COOKIE_DOMAIN is unset", async () => {
    vi.stubEnv("COOKIE_DOMAIN", undefined);
    const dead = `${SESSION}=${sessionValue("dead")}`;
    const res = await send("/login", dead, dead, `${SESSION_DEADLINE_COOKIE}=stale`);
    // The one expiry left is Supabase's own; host-only is the real scope here.
    expect(res.headers.getSetCookie()).toHaveLength(1);
    expect(expired(res, "host-only")).toEqual([SESSION]);
  });

  it("refreshes an expired token and carries it on the forward to the sibling", async () => {
    const target = "https://khaos-pluto.cotoaga.ai/systems";
    const res = await send(
      `/login?redirect_to=${encodeURIComponent(target)}`,
      `${SESSION}=${sessionValue("refreshable")}`,
      await validDeadline(),
    );
    expect(res.headers.get("location")).toBe(target);
    const cookies = res.headers.getSetCookie();
    const session = cookies.find((c) => c.startsWith(`${SESSION}=base64-`))!;
    expect(session).toMatch(/domain=\.cotoaga\.ai/i);
    expect(Buffer.from(session.split(";")[0].split("base64-")[1], "base64url").toString()).toContain(
      "next-refresh",
    );
    expect(cookies.some((c) => c.startsWith(`${FORWARDED_COOKIE}=`))).toBe(true);
    expect(expired(res, "host-only")).toEqual([]);
  });

  it("carries the expiries on the redirect to /login", async () => {
    const res = await send("/invites", `${SESSION}=${sessionValue("dead")}`);
    expect(res.headers.get("location")).toBe(
      "https://id.cotoaga.ai/login?redirectTo=%2Finvites",
    );
    expect(expired(res, "domain")).toEqual([SESSION]);
    expect(expired(res, "host-only")).toEqual([SESSION]);
  });

  it("signs out this device only on an expired deadline, and carries the expiries", async () => {
    const res = await send(
      "/account",
      `${SESSION}=${sessionValue("fresh")}`,
      `${SESSION_DEADLINE_COOKIE}=stale`,
    );
    expect(res.headers.get("location")).toBe("https://id.cotoaga.ai/login?expired=1&redirectTo=%2Faccount");
    expect(authCalls).toContain("/auth/v1/logout?scope=local");
    expect(expired(res, "domain")).toEqual([SESSION]);
    expect(expired(res, "host-only")).toEqual([SESSION_DEADLINE_COOKIE]);
  });

  it("expires the host-only variant when the session cookie is not a session", async () => {
    const res = await send("/login", `${SESSION}=base64-e3t7`);
    expect(expired(res, "host-only")).toEqual([SESSION]);
  });

  it("still answers and heals when reading the session cookie throws", async () => {
    // Mocked: on bad base64 the real client also rejects in the background.
    useRealClient = false;
    getUser.mockRejectedValue(new Error("Invalid UTF-8 sequence"));
    const res = await send("/login", `${SESSION}=base64-!!!`);
    expect(res.headers.get("location")).toBeNull();
    expect(expired(res, "host-only")).toEqual([SESSION]);
  });
});
