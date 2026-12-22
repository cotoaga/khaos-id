import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { updatePasswordAction } from "@/app/(auth)/actions";
import { createClient } from "@/lib/supabase/server";
import { verifyAccessToken } from "@/lib/jwt";
import {
  resolveSessionLifetimePref,
  safeVerifySessionDeadline,
  SESSION_DEADLINE_COOKIE,
} from "@/lib/session-deadline";
import { accountTier } from "@/lib/tier";
import { SessionLifetimeControl } from "./SessionLifetimeControl";
import { updateProfileAction, requestEmailChangeAction } from "./actions";

const ACCOUNT_DONE_MESSAGES: Record<string, string> = {
  profileUpdated: "Profile updated.",
  emailChangeSent:
    "Confirmation mail sent to your new address. Your current email stays active until you confirm.",
  emailChanged: "Email updated.",
  passwordUpdated: "Saved.",
};

function formatRemaining(deadline: number): string {
  const remainingMs = deadline * 1000 - Date.now();
  if (remainingMs <= 0) return "expired";
  const totalMinutes = Math.floor(remainingMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h remaining`;
  return `${hours}h ${minutes}m remaining`;
}

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session) redirect("/login");

  try {
    await verifyAccessToken(session.access_token);
  } catch {
    redirect(`/login?error=${encodeURIComponent("Session verification failed.")}`);
  }

  // Asked fresh: the token keeps the old preference and tier until its refresh.
  const { data: fresh } = await supabase.auth.getUser();
  const account = fresh.user ?? session.user;
  const tier = accountTier(account);
  const cookieStore = await cookies();
  const deadline = await safeVerifySessionDeadline(
    cookieStore.get(SESSION_DEADLINE_COOKIE)?.value,
  );

  const profileName = session.user.user_metadata?.name ?? "";
  const profileSurname = session.user.user_metadata?.surname ?? "";
  const doneKey = Object.keys(ACCOUNT_DONE_MESSAGES).find((key) => params[key]);

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-6 py-12">
      <header className="space-y-1">
        <h1 className="font-heading text-2xl font-semibold text-hero">
          Account
        </h1>
      </header>

      {doneKey ? <Banner text={ACCOUNT_DONE_MESSAGES[doneKey]} /> : null}
      {params.error ? <Banner text={params.error} tone="danger" /> : null}

      <section className="bg-bg-card border border-border p-4">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
          Profile
        </h2>
        <form action={updateProfileAction} className="mt-2 flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm text-text-secondary">
            Name
            <input
              type="text"
              name="name"
              defaultValue={profileName}
              required
              className="bg-bg-card border border-border px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-text-secondary">
            Surname
            <input
              type="text"
              name="surname"
              defaultValue={profileSurname}
              required
              className="bg-bg-card border border-border px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none"
            />
          </label>
          <button
            type="submit"
            className="self-start bg-cta px-3 py-2 text-sm font-medium text-text-primary transition-colors hover:bg-accent"
          >
            Save profile
          </button>
        </form>

        <form
          action={requestEmailChangeAction}
          className="mt-4 flex flex-col gap-3 border-t border-border pt-4"
        >
          <label className="flex flex-col gap-1 text-sm text-text-secondary">
            New email (current: {session.user.email})
            <input
              type="email"
              name="email"
              required
              className="bg-bg-card border border-border px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none"
            />
          </label>
          <button
            type="submit"
            className="self-start bg-cta px-3 py-2 text-sm font-medium text-text-primary transition-colors hover:bg-accent"
          >
            Change email
          </button>
        </form>
      </section>

      <section className="bg-bg-card border border-border p-4">
        <form action={updatePasswordAction} className="flex flex-col gap-3">
          <input type="hidden" name="from" value="account" />
          <label className="flex flex-col gap-1 text-sm text-text-secondary">
            New password
            <input
              type="password"
              name="password"
              required
              minLength={6}
              autoComplete="new-password"
              className="bg-bg-card border border-border px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none"
            />
          </label>
          <button
            type="submit"
            className="self-start bg-cta px-3 py-2 text-sm font-medium text-text-primary transition-colors hover:bg-accent"
          >
            Update password
          </button>
        </form>
      </section>

      {tier !== "guest" ? (
        <section className="bg-bg-card border border-border p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
            Session lifetime
          </h2>
          <p className="mt-2 text-sm text-text-primary">
            {deadline
              ? formatRemaining(deadline.deadline)
              : "No enforced deadline on this session — sign in again to establish one."}
          </p>
          <div className="mt-3">
            <SessionLifetimeControl current={resolveSessionLifetimePref(account.user_metadata)} />
          </div>
        </section>
      ) : null}

      <div className="flex items-center justify-between pt-2">
        <form action="/logout" method="post">
          <button
            type="submit"
            className="border border-dormant px-3 py-2 text-sm text-text-secondary transition-colors hover:border-accent hover:text-accent"
          >
            Sign out
          </button>
        </form>
        <div className="flex flex-wrap items-center justify-end gap-4">
          {tier === "root" ? (
            <>
              <Link
                href="/admin/users"
                className="text-sm text-link transition-opacity hover:opacity-70"
              >
                Users
              </Link>
              <Link
                href="/invites"
                className="text-sm text-link transition-opacity hover:opacity-70"
              >
                Guest invites
              </Link>
            </>
          ) : null}
          <Link
            href="/"
            className="text-sm text-link transition-opacity hover:opacity-70"
          >
            ↗ Monad field
          </Link>
          <Link
            href="/khaos"
            className="text-sm text-link transition-opacity hover:opacity-70"
          >
            KHAOS
          </Link>
        </div>
      </div>
    </main>
  );
}

function Banner({ text, tone = "success" }: { text: string; tone?: "success" | "danger" }) {
  return (
    <p
      role={tone === "danger" ? "alert" : "status"}
      className={`border px-3 py-2 text-sm ${
        tone === "danger"
          ? "border-danger bg-danger/10 text-danger"
          : "border-success bg-success/10 text-success"
      }`}
    >
      {text}
    </p>
  );
}
