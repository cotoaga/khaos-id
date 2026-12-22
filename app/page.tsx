import Link from "next/link";
import { Cormorant_Garamond, JetBrains_Mono } from "next/font/google";

import { lookAroundAction } from "@/app/(auth)/actions";
import MonadField from "@/components/hero/MonadField";
import { createClient } from "@/lib/supabase/server";

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["300", "400", "600"],
  style: ["normal", "italic"],
  variable: "--font-cormorant",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["200", "300", "400"],
  variable: "--font-jetbrains",
  display: "swap",
});

const ctaLink =
  "border-b border-[#c8a050]/30 pb-1 text-[#c8a050] uppercase tracking-[0.25em] transition hover:border-[#dcb964] hover:text-[#dcb964]";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ away?: string }>;
}) {
  const { away } = await searchParams;
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  return (
    <main
      className={`${cormorant.variable} ${jetbrainsMono.variable} min-h-screen bg-[#07070c] text-[#d4cfc6]`}
    >
      <script defer src="https://khaos-pluto.cotoaga.ai/hastings.js"></script>
      <MonadField />
      <section
        id="enter"
        className="flex flex-col items-center justify-center gap-12 px-6 py-24 text-xs sm:text-sm"
        style={{ fontFamily: "var(--font-jetbrains), monospace" }}
      >
        {away && !session ? (
          <p role="status" className="text-center">
            You were away for more than an hour. Come back in any time.
          </p>
        ) : null}
        {session ? (
          <div className="flex flex-col items-center gap-8 sm:flex-row sm:gap-16">
            <Link href="/khaos" className={ctaLink}>
              KHAOS
            </Link>
            <Link href="/account" className={ctaLink}>
              Account
            </Link>
          </div>
        ) : (
          <>
            <div className="flex flex-col items-center gap-8 sm:flex-row sm:items-start sm:gap-16">
              <Link href="/login" className={ctaLink}>
                Sign in
              </Link>
              <form action={lookAroundAction} className="flex flex-col items-center gap-3">
                <button type="submit" className={`${ctaLink} cursor-pointer`}>
                  Look around
                </button>
                <span className="text-xs opacity-60">No account needed.</span>
              </form>
            </div>
            <Link href="/request" className="text-[#c8a050] transition hover:text-[#dcb964]">
              Want to see more? Ask for access.
            </Link>
          </>
        )}
      </section>
    </main>
  );
}
