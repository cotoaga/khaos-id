"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { FORWARDED_COOKIE, forwardedCookieOptions, returnTarget } from "@/lib/return-target";
import { accountTier, landingPath } from "@/lib/tier";
import { mintVisit, VISITOR_COOKIE, visitorCookieOptions } from "@/lib/visitor";
import {
  mintAndSetSessionDeadlineCookie,
  SESSION_LIFETIME_PREFS,
  type SessionLifetimePref,
} from "@/lib/session-deadline";

function readCredentials(formData: FormData): {
  email: string;
  password: string;
} | null {
  const email = formData.get("email");
  const password = formData.get("password");
  if (typeof email !== "string" || typeof password !== "string") return null;
  const trimmedEmail = email.trim();
  if (!trimmedEmail || !password) return null;
  return { email: trimmedEmail, password };
}

function readEmail(formData: FormData): string | null {
  const email = formData.get("email");
  if (typeof email !== "string") return null;
  const trimmed = email.trim();
  return trimmed || null;
}

function readPassword(formData: FormData): string | null {
  const password = formData.get("password");
  if (typeof password !== "string" || !password) return null;
  return password;
}

function bounceWithError(target: string, error: string, returnTo: string | null = null): never {
  const back = returnTo ? `&redirect_to=${encodeURIComponent(returnTo)}` : "";
  redirect(`${target}?error=${encodeURIComponent(error)}${back}`);
}

async function requestOrigin(): Promise<string> {
  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? "http";
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  return `${proto}://${host}`;
}

// Signs in and returns where to go next; every failure redirects to /login.
async function signIn(formData: FormData): Promise<string> {
  const returnTo = returnTarget(formData.get("redirect_to"), null);
  const creds = readCredentials(formData);
  if (!creds) bounceWithError("/login", "Email and password are required.", returnTo);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: creds.email,
    password: creds.password,
  });

  if (error) bounceWithError("/login", error.message, returnTo);
  await mintAndSetSessionDeadlineCookie(data.user);
  (await cookies()).set(FORWARDED_COOKIE, "1", forwardedCookieOptions());
  return returnTo ?? landingPath(data.user);
}

export async function loginAction(formData: FormData): Promise<void> {
  redirect(await signIn(formData));
}

// For the browser that plays the portal warp before it goes there itself.
export async function loginForWarpAction(formData: FormData): Promise<string> {
  return signIn(formData);
}

export async function lookAroundAction(): Promise<void> {
  (await cookies()).set(VISITOR_COOKIE, await mintVisit(), visitorCookieOptions());
  redirect("/khaos");
}

export async function logoutAction(): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  if (error) console.error("[logout] signOut failed:", error.message);
  redirect("/");
}

export async function requestPasswordResetAction(
  formData: FormData,
): Promise<void> {
  const email = readEmail(formData);
  if (!email) bounceWithError("/forgot", "Email is required.");

  const origin = await requestOrigin();
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/reset`,
  });

  // Always return the same neutral confirmation — never leak which addresses
  // are registered.
  redirect("/forgot?sent=1");
}

export async function updatePasswordAction(formData: FormData): Promise<void> {
  const fromAccount = formData.get("from") === "account";
  const form = fromAccount ? "/account" : "/reset/confirm";
  const password = readPassword(formData);
  if (!password)
    bounceWithError(form, "A new password is required.");
  if (password.length < 6)
    bounceWithError(form, "Password must be at least 6 characters.");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.updateUser({ password });

  if (error) bounceWithError(form, error.message);
  redirect(fromAccount ? "/account?passwordUpdated=1" : landingPath(data.user));
}

export interface SessionLifetimeState {
  ok: boolean;
  error?: string;
  saved?: SessionLifetimePref;
}

export async function updateSessionLifetimePrefAction(
  prev: SessionLifetimeState | null,
  formData: FormData,
): Promise<SessionLifetimeState> {
  // `saved` survives a later failure: the menu must show what is stored.
  const fail = (error: string) => ({ ok: false, error, saved: prev?.saved });
  const pref = formData.get("pref") as SessionLifetimePref;
  if (!SESSION_LIFETIME_PREFS.includes(pref)) return fail("Invalid preference value.");

  // Applies to the next login only — never extends the running session.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("Not signed in.");
  if (accountTier(user) === "guest") return fail("Guest sessions always last 1 day.");

  const { error } = await supabase.auth.updateUser({ data: { session_lifetime_pref: pref } });

  if (error) return fail(error.message);
  return { ok: true, saved: pref };
}
