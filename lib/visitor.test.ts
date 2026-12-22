import { beforeEach, describe, expect, it } from "vitest";
import { decodeJwt } from "jose";
import { safeVerifySessionDeadline } from "@/lib/session-deadline";
import { mintVisit, readVisit, visitorCookieOptions } from "@/lib/visitor";

const minutesAgo = (m: number) => Math.floor(Date.now() / 1000) - m * 60;

beforeEach(() => {
  process.env.SESSION_DEADLINE_SECRET = "test-secret-do-not-use-in-prod";
});

describe("visitor cookie", () => {
  it("holds an expiry time and nothing else", async () => {
    const now = minutesAgo(0);
    expect(decodeJwt(await mintVisit(now))).toEqual({ exp: now + 3600 });
  });

  it("lives after 59 minutes and is over after 61", async () => {
    expect(await readVisit(await mintVisit(minutesAgo(59)))).toBe("live");
    expect(await readVisit(await mintVisit(minutesAgo(61)))).toBe("over");
  });

  it("is nothing when missing or forged", async () => {
    expect(await readVisit(undefined)).toBe("none");
    expect(await readVisit(`${await mintVisit()}x`)).toBe("none");
  });

  it("never passes as a session deadline", async () => {
    expect(await safeVerifySessionDeadline(await mintVisit())).toBeNull();
  });

  it("stays on this host", () => {
    process.env.COOKIE_DOMAIN = ".cotoaga.ai";
    expect(visitorCookieOptions()).not.toHaveProperty("domain");
    delete process.env.COOKIE_DOMAIN;
  });
});
