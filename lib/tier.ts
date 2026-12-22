// Account tiers (COT-384). Mirrors the custom_access_token_hook migration:
// root by email, a missing tier counts as guest. An unknown tier does too, so
// it never grants more than the lowest one.

import type { User } from "@supabase/supabase-js";
import { ROOT_EMAIL } from "@/lib/root";

export type AccountTier = "root" | "user" | "guest";

export type Account = Partial<Pick<User, "email" | "app_metadata" | "user_metadata">>;

export function accountTier(account: Account | null | undefined): AccountTier {
  if (account?.email === ROOT_EMAIL) return "root";
  return account?.app_metadata?.tier === "user" ? "user" : "guest";
}

// Where a sign-in ends without a valid target of its own (COT-385).
export function landingPath(account: Account | null | undefined): string {
  return accountTier(account) === "root" ? "/admin/users" : "/khaos";
}
