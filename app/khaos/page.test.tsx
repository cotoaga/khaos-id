import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const getSession = vi.fn();
const verifyAccessToken = vi.fn();

vi.mock("next/navigation", () => ({
  redirect: (target: string) => {
    throw new Error(`__REDIRECT__:${target}`);
  },
}));
vi.mock("@/lib/jwt", () => ({ verifyAccessToken }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getSession } }) }));

const { default: KhaosPage } = await import("@/app/khaos/page");
const html = async () => renderToStaticMarkup(await KhaosPage());

function signedIn(tier?: string) {
  getSession.mockResolvedValue({ data: { session: { access_token: "t" } } });
  verifyAccessToken.mockResolvedValue({ payload: { tier } });
}

beforeEach(() => {
  verifyAccessToken.mockReset();
  getSession.mockReset().mockResolvedValue({ data: { session: null } });
});

describe("/khaos", () => {
  it("shows a visitor the public services and the way in", async () => {
    const page = await html();
    expect(page).toContain('href="https://cotoaga.ai/gems/"');
    expect(page.match(/Own login/g)).toHaveLength(2);
    expect(page).toContain('href="https://khaos-mouseion.cotoaga.ai"');
    expect(page).toContain("KHAOS-Core 🚧");
    expect(page).toContain("Want to see more? Ask for access.");
    expect(page).not.toMatch(/Pluto|\/account|\/admin/);
  });

  it.each(["guest", "user", undefined, "wizard"])("shows KHAOS-Mouseion but no Pluto for tier %s", async (tier) => {
    signedIn(tier);
    const page = await html();
    expect(page).toContain("KHAOS-Mouseion");
    expect(page).toContain('href="/account"');
    expect(page).not.toMatch(/pluto|\/admin/i);
  });

  it("shows root Pluto and the console", async () => {
    signedIn("root");
    const page = await html();
    expect(page).toContain('href="https://khaos-pluto.cotoaga.ai"');
    expect(page).toContain('href="/admin/users"');
  });

  it("names the page by the wordmark's own wording", async () => {
    expect(await html()).toMatch(
      /<h1[^>]*><svg[^>]*aria-label="KHAOS\. Knowledge-Harmonizing Artificial Optimization Specialist"/,
    );
  });

  it("trusts no token that fails verification", async () => {
    signedIn("root");
    verifyAccessToken.mockRejectedValue(new Error("bad signature"));
    await expect(html()).rejects.toThrow("__REDIRECT__:/login?error=");
  });
});
