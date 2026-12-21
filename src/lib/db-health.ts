import { getDb, resolveDatabaseUrl, type Db } from "./db";

const TABLES = [
  "cards",
  "profiles",
  "sessions",
  "login_failures",
  "patch_schema",
];

export type Problem =
  "not_configured" | "tls" | "authentication" | "unreachable" | "error";

export type DatabaseHealth =
  | {
      ok: true;
      variable: string | null;
      databaseRegion: string | null;
      functionRegion: string | null;
      schemaVersion: number | null;
      rowLevelSecurity: boolean;
      publicApiAccess: boolean;
      latencyMs: number;
    }
  | {
      ok: false;
      problem: Problem;
      variable: string | null;
      functionRegion: string | null;
    };

/** A coarse, non-sensitive category for a connection failure. */
export function describeDatabaseError(error: unknown): Problem {
  const { code = "", message = "" } = (error ?? {}) as {
    code?: string;
    message?: string;
  };
  if (code === "PATCH_NO_DATABASE") return "not_configured";
  if (
    /CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ALTNAME/.test(code) ||
    /certificate/i.test(message)
  )
    return "tls";
  if (
    ["28P01", "28000", "3D000"].includes(code) ||
    /password authentication failed|tenant\/user .* not found/i.test(message)
  )
    return "authentication";
  if (
    [
      "ENOTFOUND",
      "ECONNREFUSED",
      "ECONNRESET",
      "ETIMEDOUT",
      "EAI_AGAIN",
    ].includes(code) ||
    /timeout|timed out/i.test(message)
  )
    return "unreachable";
  return "error";
}

/** The AWS region in a Supabase pooler host, e.g. "eu-west-1". */
export function databaseRegion(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const host = new URL(url).hostname;
    return (
      /^aws-\d+-([a-z0-9-]+)\.pooler\.supabase\.com$/.exec(host)?.[1] ?? null
    );
  } catch {
    return null;
  }
}

export async function checkDatabase(
  connect: () => Promise<Db> = getDb,
): Promise<DatabaseHealth> {
  const functionRegion = process.env.VERCEL_REGION ?? null;
  let variable: string | null = null;
  let url: string | undefined;
  try {
    const resolved = resolveDatabaseUrl();
    variable = resolved?.name ?? null;
    url = resolved?.url;
    const started = Date.now();
    const db = await connect();
    const [schema] = await db.query<{ version: number | null }>(
      "SELECT max(version) AS version FROM patch_schema",
    );
    const latencyMs = Date.now() - started;
    const [rls] = await db.query<{ all_on: boolean }>(
      `SELECT coalesce(bool_and(relrowsecurity), false) AS all_on
       FROM pg_class WHERE oid = ANY($1::regclass[])`,
      [TABLES.map((table) => `public.${table}`)],
    );
    const [access] = await db.query<{ granted: boolean }>(
      `SELECT coalesce(bool_or(has_table_privilege(r.rolname, 'public.' || t, 'SELECT,INSERT,UPDATE,DELETE')), false) AS granted
       FROM pg_roles r CROSS JOIN unnest($1::text[]) AS t
       WHERE r.rolname IN ('anon', 'authenticated')`,
      [TABLES],
    );
    return {
      ok: true,
      variable,
      databaseRegion: databaseRegion(url),
      functionRegion,
      schemaVersion: schema?.version ?? null,
      rowLevelSecurity: rls?.all_on ?? false,
      publicApiAccess: access?.granted ?? false,
      latencyMs,
    };
  } catch (error) {
    console.error("Database health check failed", error);
    return {
      ok: false,
      problem: describeDatabaseError(error),
      variable,
      functionRegion,
    };
  }
}
