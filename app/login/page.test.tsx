import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FORWARDED_COOKIE } from "@/lib/return-target";

const getSession = vi.fn();
let marker = false;
let action = false;

vi.mock("next/headers", () => ({
  cookies: async () => ({ has: (name: string) => marker && name === FORWARDED_COOKIE }),
  headers: async () => ({ has: (name: string) => action && name === "next-action" }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getSession } }) }));

const { default: LoginPage } = await import("@/app/login/page");
const html = async (params: Record<string, string>) =>
  renderToStaticMarkup(await LoginPage({ searchParams: Promise.resolve(params) }));

const PLUTO = "https://khaos-pluto.cotoaga.ai/systems";

beforeEach(() => {
  marker = false;
  action = false;
  getSession.mockReset().mockResolvedValue({ data: { session: null } });
});

describe("login page", () => {
  it("carries an allowed target in the form, from either parameter", async () => {
    expect(await html({ redirect_to: PLUTO, error: "nope" })).toContain(
      `name="redirect_to" value="${PLUTO}"`,
    );
    expect(await html({ redirectTo: "/invites" })).toContain('name="redirect_to" value="/invites"');
  });

  it("says in English that the session has ended", async () => {
    expect(await html({ expired: "1" })).toContain("Your session has ended. Please sign in again.");
  });

  it("drops a hostile target", async () => {
    expect(await html({ redirect_to: "https://evil.example" })).not.toContain("evil.example");
  });

  it("tells someone a sibling sent back, and offers the way on", async () => {
    marker = true;
    getSession.mockResolvedValue({ data: { session: {} } });
    const page = await html({ redirect_to: PLUTO });
    expect(page).toContain("already signed in");
    expect(page).toContain(`href="${PLUTO}"`);
  });

  it("stays quiet when it re-renders under the warp", async () => {
    marker = action = true;
    getSession.mockResolvedValue({ data: { session: {} } });
    expect(await html({})).not.toContain("already signed in");
  });

  it("does not touch the session without the marker, and survives a broken cookie with it", async () => {
    getSession.mockRejectedValue(new Error("Invalid UTF-8 sequence"));
    expect(await html({})).not.toContain("already signed in");
    expect(getSession).not.toHaveBeenCalled();
    marker = true;
    expect(await html({})).not.toContain("already signed in");
  });
});
