import { cookies } from "next/headers";
import Link from "next/link";
import { loginAction } from "@/app/(auth)/actions";
import { FORWARDED_COOKIE, returnTarget } from "@/lib/return-target";
import { createClient } from "@/lib/supabase/server";

// An undecodable cookie throws; middleware is already expiring it.
async function hasSession(): Promise<boolean> {
  try {
    const supabase = await createClient();
    return (await supabase.auth.getSession()).data.session !== null;
  } catch {
    return false;
  }
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    expired?: string;
    redirect_to?: string;
    redirectTo?: string;
  }>;
}) {
  const { error, expired, redirect_to, redirectTo } = await searchParams;
  const returnTo = returnTarget(redirect_to, redirectTo);
  const cameBack = !error && (await cookies()).has(FORWARDED_COOKIE) && (await hasSession());

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-6 py-16">
      <script defer src="https://khaos-pluto.cotoaga.ai/hastings.js"></script>
      <header className="space-y-1">
        <h1 className="font-heading text-2xl font-semibold text-hero">
          Sign in
        </h1>
        <p className="text-sm text-text-secondary">
          Existing identity from khaos-id Supabase Auth.
        </p>
      </header>

      {expired ? (
        <p
          role="status"
          className="border border-info bg-info/10 px-3 py-2 text-sm text-info"
        >
          Session abgelaufen — please sign in again.
        </p>
      ) : null}

      {cameBack ? (
        <p role="status" className="border border-info bg-info/10 px-3 py-2 text-sm text-info">
          You are already signed in. If a page sent you back here, your account may not have
          access to it.{" "}
          <a className="underline" href={returnTo ?? "/account"}>
            Try again
          </a>{" "}
          or go to{" "}
          <a className="underline" href="/account">
            your account
          </a>
          .
        </p>
      ) : null}

      <form action={loginAction} className="flex flex-col gap-3">
        {returnTo ? <input type="hidden" name="redirect_to" value={returnTo} /> : null}
        <label className="flex flex-col gap-1 text-sm text-text-secondary">
          Email
          <input
            type="email"
            name="email"
            required
            autoComplete="email"
            className="bg-bg-card border border-border px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-text-secondary">
          Password
          <input
            type="password"
            name="password"
            required
            autoComplete="current-password"
            className="bg-bg-card border border-border px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none"
          />
        </label>
        <Link
          className="-mt-1 self-end text-xs text-text-secondary underline hover:text-link"
          href="/forgot"
        >
          Forgot password?
        </Link>
        {error ? (
          <p
            role="alert"
            className="border border-danger bg-danger/10 px-3 py-2 text-sm text-danger"
          >
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          className="bg-cta px-3 py-2 text-sm font-medium text-text-primary transition-colors hover:bg-accent"
        >
          Sign in
        </button>
      </form>

      <p className="text-sm text-text-secondary">
        No account?{" "}
        <Link className="text-link underline" href="/request">
          Request access
        </Link>
      </p>
    </main>
  );
}
