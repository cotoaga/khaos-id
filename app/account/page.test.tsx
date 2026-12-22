import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const getUser = vi.fn();

// The token as it stays until its next refresh: old tier, old preference.
const stale = { tier: "guest", user_metadata: { session_lifetime_pref: "7d" } };

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/jwt", () => ({
  verifyAccessToken: async () => ({ payload: stale, protectedHeader: { alg: "ES256" } }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser,
      getSession: async () => ({
        data: { session: { access_token: "t", user: { app_metadata: {}, ...stale } } },
      }),
    },
  }),
}));

const { default: AccountPage } = await import("@/app/account/page");
const html = async () =>
  renderToStaticMarkup(await AccountPage({ searchParams: Promise.resolve({}) }));

beforeEach(() => {
  getUser.mockReset();
});

describe("account page — for guests and users", () => {
  it.each(["guest", "user"])("offers a %s name, email and password, and no token details", async (tier) => {
    getUser.mockResolvedValue({ data: { user: { app_metadata: { tier }, user_metadata: {} } } });
    const page = await html();
    for (const name of ["name", "surname", "email", "password"]) {
      expect(page).toContain(`name="${name}"`);
    }
    expect(page).not.toMatch(/claims|JWKS|Signature|pluto|\/admin|\/invites/i);
  });
});

describe("account page — session lifetime", () => {
  it("shows the stored preference after a reload, not the token's old one", async () => {
    getUser.mockResolvedValue({
      data: {
        user: { app_metadata: { tier: "user" }, user_metadata: { session_lifetime_pref: "1h" } },
      },
    });
    expect(await html()).toMatch(/<option[^>]*value="1h"[^>]*selected=""/);
  });

  it("shows a guest no session lifetime", async () => {
    getUser.mockResolvedValue({
      data: {
        user: { app_metadata: { tier: "guest" }, user_metadata: { session_lifetime_pref: "7d" } },
      },
    });
    const page = await html();
    expect(page).not.toContain("<select");
    expect(page).not.toContain("Session lifetime");
  });
});
