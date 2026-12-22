import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const verifyAccessToken = vi.fn();

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  notFound: () => {
    throw new Error("__NOT_FOUND__");
  },
}));
vi.mock("@/lib/jwt", () => ({ verifyAccessToken }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getSession: async () => ({ data: { session: { access_token: "t", user: { id: "u1" } } } }),
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    auth: { admin: { listUsers: async () => ({ data: { users: [] } }) } },
  }),
}));

const { default: AdminUsersPage } = await import("@/app/admin/users/page");
const { default: InvitesPage } = await import("@/app/invites/page");
const { TokenDetails } = await import("@/app/admin/users/TokenDetails");

beforeEach(() => {
  verifyAccessToken.mockReset();
});

describe("console", () => {
  it.each(["guest", "user"])("answers a %s with 404, on the user list and on invites", async (tier) => {
    verifyAccessToken.mockResolvedValue({ payload: { tier } });
    const searchParams = Promise.resolve({});
    await expect(AdminUsersPage({ searchParams })).rejects.toThrow("__NOT_FOUND__");
    await expect(InvitesPage({ searchParams })).rejects.toThrow("__NOT_FOUND__");
  });

  it("shows root the claims of their own token", async () => {
    verifyAccessToken.mockResolvedValue({
      payload: { sub: "u1", tier: "root", aal: "aal1" },
      protectedHeader: { alg: "ES256", kid: "k1" },
    });
    const html = renderToStaticMarkup(await TokenDetails());
    for (const text of ["Signature verified", "k1", "Core claims", "Other claims", "aal1"]) {
      expect(html).toContain(text);
    }
  });
});
