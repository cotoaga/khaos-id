import { verifyAccessToken } from "@/lib/jwt";
import { createClient } from "@/lib/supabase/server";

const CORE_CLAIMS = ["sub", "email", "aud", "iss", "exp", "iat", "role", "tier"];

function formatClaim(key: string, value: unknown): string {
  if (value === undefined || value === null) return "—";
  if ((key === "exp" || key === "iat") && typeof value === "number") {
    return `${value} (${new Date(value * 1000).toISOString()})`;
  }
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

// Root's own token, for debugging. Render it behind requireRootOr404 only.
export async function TokenDetails() {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return null;

  const { payload, protectedHeader } = await verifyAccessToken(session.access_token);
  const claims = payload as Record<string, unknown>;
  const others = Object.keys(claims).filter((key) => !CORE_CLAIMS.includes(key));

  return (
    <>
      <section className="bg-bg-card border border-border p-4">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
          JWKS verification
        </h2>
        <p className="mt-2 text-sm">
          <span className="font-medium text-success">Signature verified</span> against{" "}
          <code className="break-all font-mono text-xs text-code">
            {process.env.SUPABASE_JWKS_URL}
          </code>{" "}
          · alg <code className="font-mono text-xs text-code">{protectedHeader.alg}</code> · kid{" "}
          <code className="font-mono text-xs text-code">{protectedHeader.kid ?? "—"}</code>.
        </p>
      </section>
      <Claims title="Core claims" claims={claims} names={CORE_CLAIMS} />
      <Claims title="Other claims" claims={claims} names={others.sort()} />
    </>
  );
}

function Claims({
  title,
  claims,
  names,
}: {
  title: string;
  claims: Record<string, unknown>;
  names: string[];
}) {
  return (
    <section className="bg-bg-card border border-border p-4">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">{title}</h2>
      <dl className="mt-2 grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1 text-sm">
        {names.map((name) => (
          <div key={name} className="contents">
            <dt className="font-mono text-text-secondary">{name}</dt>
            <dd className="break-all font-mono text-text-primary">
              {formatClaim(name, claims[name])}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
