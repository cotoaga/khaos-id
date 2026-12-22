import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const getSession = vi.fn();

vi.mock("next/font/google", () => ({
  Cormorant_Garamond: () => ({ variable: "" }),
  JetBrains_Mono: () => ({ variable: "" }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getSession } }) }));

const { default: Home } = await import("@/app/page");
const html = async (params: Record<string, string> = {}) =>
  renderToStaticMarkup(await Home({ searchParams: Promise.resolve(params) }));
const AWAY = "You were away for more than an hour. Come back in any time.";

beforeEach(() => {
  getSession.mockReset().mockResolvedValue({ data: { session: null } });
});

describe("front door", () => {
  it("offers sign-in, a look around and the request link below the monad", async () => {
    const page = await html();
    const below = page.slice(page.indexOf('id="enter"'));
    for (const text of [
      "Sign in",
      "Look around",
      "No account needed.",
      "Want to see more? Ask for access.",
    ]) {
      expect(below).toContain(text);
    }
    expect(page).not.toContain(AWAY);
  });

  it("says when the visitor hour is over", async () => {
    expect(await html({ away: "1" })).toContain(AWAY);
  });

  it("leads a signed-in person on instead", async () => {
    getSession.mockResolvedValue({ data: { session: {} } });
    const page = await html({ away: "1" });
    expect(page).toContain('href="/khaos"');
    expect(page).not.toContain("Look around</button>");
    expect(page).not.toContain(AWAY);
  });
});
