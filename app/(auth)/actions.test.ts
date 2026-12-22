import { beforeEach, describe, expect, it, vi } from "vitest";
import { ROOT_EMAIL } from "@/lib/root";

const signInWithPassword = vi.fn();
const signOut = vi.fn();
const resetPasswordForEmail = vi.fn();
const updateUser = vi.fn();
const getUser = vi.fn();
const cookieSet = vi.fn();

vi.mock("next/navigation", () => ({
  redirect: (target: string) => {
    throw new Error(`__REDIRECT__:${target}`);
  },
}));

vi.mock("next/headers", () => ({
  headers: async () =>
    new Map([
      ["x-forwarded-proto", "https"],
      ["host", "khaos-id.test"],
    ]),
  cookies: async () => ({ set: cookieSet }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      signInWithPassword,
      signOut,
      resetPasswordForEmail,
      updateUser,
      getUser,
    },
  }),
}));

process.env.SESSION_DEADLINE_SECRET = "test-secret-do-not-use-in-prod";

const {
  loginAction,
  loginForWarpAction,
  lookAroundAction,
  logoutAction,
  requestPasswordResetAction,
  updatePasswordAction,
  updateSessionLifetimePrefAction,
} = await import("@/app/(auth)/actions");
const { SESSION_DEADLINE_COOKIE, verifySessionDeadline } = await import("@/lib/session-deadline");
const { FORWARDED_COOKIE } = await import("@/lib/return-target");
const { readVisit, VISITOR_COOKIE } = await import("@/lib/visitor");

function fd(values: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}

async function captureRedirect(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("__REDIRECT__:")) {
      return e.message.slice("__REDIRECT__:".length);
    }
    throw e;
  }
  throw new Error("expected a redirect");
}

beforeEach(() => {
  signInWithPassword.mockReset();
  signOut.mockReset();
  resetPasswordForEmail.mockReset();
  updateUser.mockReset();
  getUser.mockReset().mockResolvedValue({ data: { user: { app_metadata: { tier: "user" } } } });
  cookieSet.mockReset();
});

describe("loginAction", () => {
  it("redirects to /khaos and mints a deadline cookie from the user's preference", async () => {
    signInWithPassword.mockResolvedValue({
      data: {
        user: { app_metadata: { tier: "user" }, user_metadata: { session_lifetime_pref: "7d" } },
      },
      error: null,
    });
    const target = await captureRedirect(
      loginAction(fd({ email: "a@b.com", password: "secret-123" })),
    );
    expect(target).toBe("/khaos");
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: "a@b.com",
      password: "secret-123",
    });
    expect(cookieSet).toHaveBeenCalledWith(
      SESSION_DEADLINE_COOKIE,
      expect.any(String),
      expect.objectContaining({ maxAge: 60 * 60 * 24 * 7 }),
    );
  });

  it("ends a user's session after 1 hour when that is the choice", async () => {
    signInWithPassword.mockResolvedValue({
      data: {
        user: { app_metadata: { tier: "user" }, user_metadata: { session_lifetime_pref: "1h" } },
      },
      error: null,
    });
    await captureRedirect(loginAction(fd({ email: "a@b.com", password: "secret-123" })));
    const [, token, options] = cookieSet.mock.calls.find(([n]) => n === SESSION_DEADLINE_COOKIE)!;
    expect(options).toMatchObject({ maxAge: 3600 });
    const { deadline } = await verifySessionDeadline(token);
    expect(Math.abs(deadline - Date.now() / 1000 - 3600)).toBeLessThan(5);
  });

  it("gives a guest 1 day even with 7d in user_metadata", async () => {
    signInWithPassword.mockResolvedValue({
      data: {
        user: { app_metadata: { tier: "guest" }, user_metadata: { session_lifetime_pref: "7d" } },
      },
      error: null,
    });
    await captureRedirect(loginAction(fd({ email: "a@b.com", password: "secret-123" })));
    expect(cookieSet).toHaveBeenCalledWith(
      SESSION_DEADLINE_COOKIE,
      expect.any(String),
      expect.objectContaining({ maxAge: 60 * 60 * 24 }),
    );
  });

  it("defaults to the 1d deadline when no preference is stored", async () => {
    signInWithPassword.mockResolvedValue({
      data: { user: { user_metadata: {} } },
      error: null,
    });
    await captureRedirect(
      loginAction(fd({ email: "a@b.com", password: "secret-123" })),
    );
    expect(cookieSet).toHaveBeenCalledWith(
      SESSION_DEADLINE_COOKIE,
      expect.any(String),
      expect.objectContaining({ maxAge: 60 * 60 * 24 }),
    );
  });

  it("redirects back with error on invalid credentials", async () => {
    signInWithPassword.mockResolvedValue({
      error: { message: "Invalid login credentials" },
    });
    const target = await captureRedirect(
      loginAction(fd({ email: "a@b.com", password: "secret-123" })),
    );
    expect(target).toBe(
      "/login?error=" + encodeURIComponent("Invalid login credentials"),
    );
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it("returns to an allowed sibling and marks the forward", async () => {
    signInWithPassword.mockResolvedValue({ data: { user: {} }, error: null });
    const redirect_to = "https://khaos-pluto.cotoaga.ai/systems?tab=1";
    const target = await captureRedirect(
      loginAction(fd({ email: "a@b.com", password: "secret-123", redirect_to })),
    );
    expect(target).toBe(redirect_to);
    expect(cookieSet).toHaveBeenCalledWith(FORWARDED_COOKIE, "1", expect.anything());
  });

  it.each([
    "https://evil.example",
    "//evil.example",
    "https://id.cotoaga.ai.evil.example",
    "javascript:alert(1)",
    "/\\evil.example",
  ])("lands on /khaos for the hostile target %j", async (redirect_to) => {
    signInWithPassword.mockResolvedValue({ data: { user: {} }, error: null });
    const target = await captureRedirect(
      loginAction(fd({ email: "a@b.com", password: "secret-123", redirect_to })),
    );
    expect(target).toBe("/khaos");
  });

  it("lands root on the console, unless a target was asked for", async () => {
    signInWithPassword.mockResolvedValue({ data: { user: { email: ROOT_EMAIL } }, error: null });
    const login = (extra: Record<string, string>) =>
      captureRedirect(loginAction(fd({ email: "a@b.com", password: "x", ...extra })));
    expect(await login({})).toBe("/admin/users");
    expect(await login({ redirect_to: "/invites" })).toBe("/invites");
  });

  it("carries the target through a failed attempt, and drops a hostile one", async () => {
    signInWithPassword.mockResolvedValue({ error: { message: "nope" } });
    const attempt = (redirect_to: string) =>
      captureRedirect(loginAction(fd({ email: "a@b.com", password: "x", redirect_to })));
    expect(await attempt("/invites")).toBe("/login?error=nope&redirect_to=%2Finvites");
    expect(await attempt("//evil.example")).toBe("/login?error=nope");
  });

  it("rejects missing password before hitting Supabase", async () => {
    const target = await captureRedirect(
      loginAction(fd({ email: "a@b.com" })),
    );
    expect(target).toMatch(/^\/login\?error=/);
    expect(signInWithPassword).not.toHaveBeenCalled();
  });
});

describe("loginForWarpAction", () => {
  it("returns the server's choice of target, with the session already set", async () => {
    signInWithPassword.mockResolvedValue({ data: { user: {} }, error: null });
    const go = (redirect_to: string) =>
      loginForWarpAction(fd({ email: "a@b.com", password: "x", redirect_to }));
    expect(await go("/invites")).toBe("/invites");
    expect(await go("https://evil.example")).toBe("/khaos");
    expect(cookieSet).toHaveBeenCalledWith(SESSION_DEADLINE_COOKIE, expect.any(String), expect.anything());
  });

  it("bounces a wrong password like the plain form", async () => {
    signInWithPassword.mockResolvedValue({ error: { message: "nope" } });
    const target = await captureRedirect(loginForWarpAction(fd({ email: "a@b.com", password: "x" })));
    expect(target).toBe("/login?error=nope");
    expect(cookieSet).not.toHaveBeenCalled();
  });
});

describe("lookAroundAction", () => {
  it("sets the visitor cookie, touches no account, and opens /khaos", async () => {
    expect(await captureRedirect(lookAroundAction())).toBe("/khaos");
    expect(cookieSet).toHaveBeenCalledOnce();
    const [name, token] = cookieSet.mock.calls[0];
    expect(name).toBe(VISITOR_COOKIE);
    expect(await readVisit(token)).toBe("live");
    expect(signInWithPassword).not.toHaveBeenCalled();
  });
});

describe("updateSessionLifetimePrefAction", () => {
  it("persists a valid preference to user_metadata", async () => {
    updateUser.mockResolvedValue({ error: null });
    const result = await updateSessionLifetimePrefAction(
      null,
      fd({ pref: "7d" }),
    );
    expect(result).toEqual({ ok: true, saved: "7d" });
    expect(updateUser).toHaveBeenCalledWith({
      data: { session_lifetime_pref: "7d" },
    });
    // Preference changes never retroactively extend the running session.
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it("rejects a value outside the preset list without calling Supabase", async () => {
    const result = await updateSessionLifetimePrefAction(
      null,
      fd({ pref: "30d" }),
    );
    expect(result.ok).toBe(false);
    expect(updateUser).not.toHaveBeenCalled();
  });

  it.each([{ tier: "guest" }, {}, { tier: "visitor" }])(
    "refuses an account with app_metadata %j",
    async (app_metadata) => {
      getUser.mockResolvedValue({ data: { user: { app_metadata } } });
      const result = await updateSessionLifetimePrefAction(null, fd({ pref: "7d" }));
      expect(result.ok).toBe(false);
      expect(updateUser).not.toHaveBeenCalled();
    },
  );

  it("refuses without a session, and keeps the last saved value on failure", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const result = await updateSessionLifetimePrefAction(
      { ok: true, saved: "1h" },
      fd({ pref: "7d" }),
    );
    expect(result).toMatchObject({ ok: false, saved: "1h" });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("surfaces a Supabase error", async () => {
    updateUser.mockResolvedValue({ error: { message: "Not authenticated" } });
    const result = await updateSessionLifetimePrefAction(
      null,
      fd({ pref: "1h" }),
    );
    expect(result).toEqual({ ok: false, error: "Not authenticated" });
  });
});

describe("logoutAction", () => {
  it("signs out and redirects home", async () => {
    signOut.mockResolvedValue({ error: null });
    const target = await captureRedirect(logoutAction());
    expect(target).toBe("/");
    expect(signOut).toHaveBeenCalled();
  });

  it("logs and still redirects when signOut errors", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    signOut.mockResolvedValue({ error: { message: "boom" } });
    const target = await captureRedirect(logoutAction());
    expect(target).toBe("/");
    expect(consoleError).toHaveBeenCalledWith("[logout] signOut failed:", "boom");
    consoleError.mockRestore();
  });
});

describe("requestPasswordResetAction", () => {
  it("triggers Supabase recovery and redirects to neutral confirmation", async () => {
    resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
    const target = await captureRedirect(
      requestPasswordResetAction(fd({ email: " a@b.com " })),
    );
    expect(target).toBe("/forgot?sent=1");
    expect(resetPasswordForEmail).toHaveBeenCalledWith("a@b.com", {
      redirectTo: "https://khaos-id.test/reset",
    });
  });

  it("yields the same neutral confirmation when Supabase reports an error (no enumeration)", async () => {
    resetPasswordForEmail.mockResolvedValue({
      data: null,
      error: { message: "User not found" },
    });
    const target = await captureRedirect(
      requestPasswordResetAction(fd({ email: "ghost@b.com" })),
    );
    expect(target).toBe("/forgot?sent=1");
  });

  it("rejects missing email before hitting Supabase", async () => {
    const target = await captureRedirect(
      requestPasswordResetAction(fd({})),
    );
    expect(target).toMatch(/^\/forgot\?error=/);
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });
});

describe("updatePasswordAction", () => {
  it("redirects to /khaos on success", async () => {
    updateUser.mockResolvedValue({ data: {}, error: null });
    const target = await captureRedirect(
      updatePasswordAction(fd({ password: "pw-abc-123" })),
    );
    expect(target).toBe("/khaos");
    expect(updateUser).toHaveBeenCalledWith({ password: "pw-abc-123" });
  });

  it("redirects back with error when Supabase rejects", async () => {
    updateUser.mockResolvedValue({
      data: null,
      error: { message: "Recovery session expired" },
    });
    const target = await captureRedirect(
      updatePasswordAction(fd({ password: "pw-abc-123" })),
    );
    expect(target).toBe(
      "/reset/confirm?error=" +
        encodeURIComponent("Recovery session expired"),
    );
  });

  it("stays on /account when the change was made there", async () => {
    updateUser.mockResolvedValueOnce({ data: {}, error: null });
    const change = (password: string) =>
      captureRedirect(updatePasswordAction(fd({ password, from: "account" })));
    expect(await change("pw-abc-123")).toBe("/account?passwordUpdated=1");
    expect(await change("short")).toMatch(/^\/account\?error=/);
  });

  it("rejects short password before hitting Supabase", async () => {
    const target = await captureRedirect(
      updatePasswordAction(fd({ password: "short" })),
    );
    expect(target).toMatch(/^\/reset\/confirm\?error=/);
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("rejects empty password before hitting Supabase", async () => {
    const target = await captureRedirect(updatePasswordAction(fd({})));
    expect(target).toMatch(/^\/reset\/confirm\?error=/);
    expect(updateUser).not.toHaveBeenCalled();
  });
});
