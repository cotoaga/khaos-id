import { describe, expect, it } from "vitest";
import { returnTarget } from "@/lib/return-target";

describe("returnTarget — allowed", () => {
  it.each([
    ["https://khaos-pluto.cotoaga.ai/systems?tab=a%20b", "https://khaos-pluto.cotoaga.ai/systems?tab=a%20b"],
    [
      "https://khaos-mouseion.cotoaga.ai/api/auth/callback?next=%2Fwhoami",
      "https://khaos-mouseion.cotoaga.ai/api/auth/callback?next=%2Fwhoami",
    ],
    ["/invites", "/invites"],
    ["/review?token=abc", "/review?token=abc"],
  ])("%s", (raw, expected) => {
    expect(returnTarget(raw, null)).toBe(expected);
    expect(returnTarget(null, raw)).toBe(expected);
  });

  it("falls back to the second value when the first is refused", () => {
    expect(returnTarget("https://evil.example", "/invites")).toBe("/invites");
  });
});

describe("returnTarget — refused", () => {
  it.each([
    "https://evil.example",
    "//evil.example",
    "///evil.example",
    "https://id.cotoaga.ai.evil.example",
    "https://khaos-pluto.cotoaga.ai.evil.example",
    "https://evil-khaos-pluto.cotoaga.ai",
    "https://unknown.cotoaga.ai",
    "https://cotoaga.ai",
    "https://khaos-pluto.cotoaga.ai@evil.example",
    "https://evil.example@khaos-pluto.cotoaga.ai",
    "https://khaos-pluto.cotoaga.ai:8443/",
    "https://khaos-pluto.cotoaga.ai./",
    "http://khaos-pluto.cotoaga.ai/",
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "java\nscript:alert(1)",
    "data:text/html,x",
    "\\\\evil.example",
    "/\\evil.example",
    "\\/evil.example",
    "https:\\\\evil.example",
    "https://evil.example\\@khaos-pluto.cotoaga.ai",
    "/\t/evil.example",
    "/\n/evil.example",
    " //evil.example",
    // Normalises to the path "//evil.example", which a browser reads as a host.
    "/.//evil.example",
    "/x/..//evil.example",
    "/%2e//evil.example",
    "invites",
    "",
  ])("%j", (raw) => {
    expect(returnTarget(raw, null)).toBeNull();
  });

  it.each([null, undefined, 7, ["/invites", "/account"]])("non-string %j", (raw) => {
    expect(returnTarget(raw, undefined)).toBeNull();
  });
});
