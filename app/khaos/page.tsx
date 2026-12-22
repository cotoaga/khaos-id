import Link from "next/link";
import { redirect } from "next/navigation";
import { verifyAccessToken } from "@/lib/jwt";
import { servicesFor, type Level } from "@/lib/services";
import { createClient } from "@/lib/supabase/server";
import { Sigil } from "./Sigil";
import { Sky } from "./Sky";
import { Wordmark } from "./Wordmark";

// Middleware lets nobody in without a session or a running visit, so no
// session means visitor here.
async function currentLevel(): Promise<Level> {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return "visitor";
  try {
    const { payload } = await verifyAccessToken(session.access_token);
    return payload.tier === "root" || payload.tier === "user" ? payload.tier : "guest";
  } catch {
    redirect(`/login?error=${encodeURIComponent("Session verification failed.")}`);
  }
}

export default async function KhaosPage() {
  const level = await currentLevel();
  const link =
    "text-link underline hover:text-accent focus-visible:text-accent focus-visible:outline-2 focus-visible:outline-accent";

  return (
    <main className="sand-accent flex min-h-svh select-none flex-col px-4 py-5 min-[821px]:p-8">
      <Sky />
      <header className="relative flex items-start justify-between gap-4">
        <Wordmark />
        <Sigil />
      </header>
      <div className="relative mx-auto flex w-full max-w-248 flex-1 flex-col">
        {/* Keeps the upper part of the sky free for the black hole. */}
        <div className="min-h-[44svh] flex-1 min-[821px]:min-h-[52svh]" />
        <ul className="grid grid-cols-2 gap-3 min-[821px]:grid-cols-4">
          {servicesFor(level).map((service) => (
            <li key={service.url}>
              <a
                href={service.url}
                className="flex h-full flex-wrap items-baseline justify-between gap-x-3 border border-border bg-bg-primary/70 px-4 py-3.5 text-text-primary transition-colors hover:border-accent hover:text-accent focus-visible:border-accent focus-visible:text-accent focus-visible:outline-2 focus-visible:outline-accent"
              >
                {service.name}
                {service.ownLogin ? (
                  <span className="text-xs text-text-secondary">Own login</span>
                ) : null}
              </a>
            </li>
          ))}
        </ul>
        <nav className="mt-6 flex flex-wrap gap-6 text-sm">
          {level === "visitor" ? (
            <>
              <Link href="/login" className={link}>
                Sign in
              </Link>
              <Link href="/request" className={link}>
                Want to see more? Ask for access.
              </Link>
            </>
          ) : (
            <Link href="/account" className={link}>
              Account
            </Link>
          )}
          {level === "root" ? (
            <Link href="/admin/users" className={link}>
              Users
            </Link>
          ) : null}
        </nav>
      </div>
    </main>
  );
}
