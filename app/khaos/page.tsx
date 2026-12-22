import Link from "next/link";
import { redirect } from "next/navigation";
import { verifyAccessToken } from "@/lib/jwt";
import { servicesFor, type Level } from "@/lib/services";
import { createClient } from "@/lib/supabase/server";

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
  const link = "text-link underline hover:text-accent";

  return (
    <div className="night">
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-10 px-6 py-16">
        <h1 className="font-heading text-2xl font-semibold text-hero">KHAOS</h1>
        <ul className="grid gap-3 sm:grid-cols-2">
          {servicesFor(level).map((service) => (
            <li key={service.url}>
              <a
                href={service.url}
                className="flex h-full items-baseline justify-between gap-3 border border-border p-4 text-text-primary transition-colors hover:border-accent hover:text-accent"
              >
                {service.name}
                {service.ownLogin ? (
                  <span className="text-xs text-text-secondary">Own login</span>
                ) : null}
              </a>
            </li>
          ))}
        </ul>
        <nav className="flex flex-wrap gap-6 text-sm">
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
      </main>
    </div>
  );
}
