// The visitor hour (COT-385): looking around without an account. The cookie
// holds a signed expiry time and nothing else — no id, nothing to count by.

import { errors, jwtVerify, SignJWT } from "jose";
import { secretKey } from "@/lib/session-deadline";

export const VISITOR_COOKIE = "khaos_visitor";
const IDLE_SECONDS = 60 * 60;

export async function mintVisit(now: number = Math.floor(Date.now() / 1000)): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime(now + IDLE_SECONDS)
    .sign(secretKey());
}

export async function readVisit(token: string | undefined): Promise<"live" | "over" | "none"> {
  if (!token) return "none";
  try {
    await jwtVerify(token, secretKey(), { requiredClaims: ["exp"] });
    return "live";
  } catch (e) {
    return e instanceof errors.JWTExpired ? "over" : "none";
  }
}

// No domain: siblings never see it. No maxAge: the browser would drop the
// cookie with the hour, and nobody could be told that the hour is over.
export function visitorCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  };
}
