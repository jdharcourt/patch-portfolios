import { mkdir } from "node:fs/promises";
import { Pool, type PoolConfig } from "pg";
import { SUPABASE_ROOT_CA } from "./supabase-ca";

export type Db = {
  query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<T[]>;
};

type Engine = Db & { exec(sql: string): Promise<void> };

// Bump when SCHEMA changes. Runs once per version, serialized by an advisory lock
// held for the implicit transaction of this multi-statement query.
export const SCHEMA_VERSION = 2;
const SCHEMA = `
SELECT pg_advisory_xact_lock(724053101);
CREATE TABLE IF NOT EXISTS patch_schema (version integer NOT NULL);
CREATE SEQUENCE IF NOT EXISTS card_number_seq;
CREATE TABLE IF NOT EXISTS cards (
  id text PRIMARY KEY,
  status text NOT NULL DEFAULT 'unclaimed' CHECK (status IN ('unclaimed', 'claimed')),
  claim_hash text,
  reset_hash text,
  reset_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz
);
-- v2: card programming from the iOS app. link_issued_via records who last
-- received the card's setup link ('csv', 'admin' or 'app'); only unwritten
-- 'app' links whose lease has expired may be rotated and handed out again.
ALTER TABLE cards ADD COLUMN IF NOT EXISTS link_issued_via text NOT NULL DEFAULT 'csv';
ALTER TABLE cards ADD COLUMN IF NOT EXISTS lease_until timestamptz;
ALTER TABLE cards ADD COLUMN IF NOT EXISTS written_at timestamptz;
CREATE TABLE IF NOT EXISTS profiles (
  card_id text PRIMARY KEY REFERENCES cards (id),
  slug text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  data jsonb NOT NULL,
  custom_html text NOT NULL DEFAULT '',
  use_custom_html boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  role text NOT NULL,
  card_id text REFERENCES cards (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
ALTER TABLE sessions DROP CONSTRAINT IF EXISTS sessions_role_check;
ALTER TABLE sessions ADD CONSTRAINT sessions_role_check
  CHECK (role IN ('owner', 'admin', 'device'));
CREATE TABLE IF NOT EXISTS login_failures (
  account text PRIMARY KEY,
  failures integer NOT NULL,
  first_failure_at timestamptz NOT NULL,
  locked_until timestamptz
);
-- Supabase exposes the public schema through its Data API. With RLS on and no
-- policies, its anon/authenticated roles see nothing; this app connects as the
-- table owner, which RLS does not restrict.
ALTER TABLE cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_failures ENABLE ROW LEVEL SECURITY;
ALTER TABLE patch_schema ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON cards, profiles, sessions, login_failures, patch_schema FROM anon, authenticated;
    REVOKE ALL ON SEQUENCE card_number_seq FROM anon, authenticated;
  END IF;
END $$;
DELETE FROM patch_schema;
INSERT INTO patch_schema (version) VALUES (${SCHEMA_VERSION});
`;

async function ensureSchema(engine: Engine): Promise<void> {
  const [found] = await engine.query<{ present: boolean }>(
    "SELECT to_regclass('patch_schema') IS NOT NULL AS present",
  );
  if (found?.present) {
    const [row] = await engine.query<{ version: number | null }>(
      "SELECT max(version) AS version FROM patch_schema",
    );
    if ((row?.version ?? 0) >= SCHEMA_VERSION) return;
  }
  await engine.exec(SCHEMA);
}

/**
 * Builds pg options from a connection string. TLS is always verified: Supabase
 * hosts are checked against Supabase's root CA, other hosts against the system
 * store, and DATABASE_CA_CERT can supply another CA.
 */
export function connectionConfig(
  url: string,
  caOverride = process.env.DATABASE_CA_CERT,
): PoolConfig {
  const parsed = new URL(url);
  // These would replace the ssl option below and drop the CA.
  for (const key of [
    "ssl",
    "sslmode",
    "sslrootcert",
    "sslcert",
    "sslkey",
    "sslpassword",
    "uselibpqcompat",
  ])
    parsed.searchParams.delete(key);
  const host = parsed.hostname;
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(host);
  const supabase = /(^|\.)supabase\.(co|com)$/.test(host);
  const ca =
    caOverride?.replace(/\\n/g, "\n") ||
    (supabase ? SUPABASE_ROOT_CA : undefined);
  return {
    connectionString: parsed.toString(),
    ssl: local ? false : { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
    max: 5,
    idleTimeoutMillis: 10_000,
  };
}

// Kept on globalThis: Next.js can load this module once per route bundle, and two
// embedded databases on one folder would not see each other's writes.
const shared = globalThis as typeof globalThis & { __patchDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  shared.__patchDb ??= open().catch((error) => {
    shared.__patchDb = undefined;
    throw error;
  });
  return shared.__patchDb;
}

/**
 * Finds the Postgres connection string. The Supabase integration on Vercel sets
 * POSTGRES_URL (pooled), or <PREFIX>_POSTGRES_URL when connected with a custom
 * prefix. The direct and Prisma variants are deliberately not used.
 */
export function resolveDatabaseUrl(
  env: Record<string, string | undefined> = process.env,
): { name: string; url: string } | undefined {
  for (const name of ["DATABASE_URL", "POSTGRES_URL"])
    if (env[name]) return { name, url: env[name]! };
  const prefixed = Object.keys(env)
    .filter((name) => /^[A-Z0-9_]+_POSTGRES_URL$/.test(name) && env[name])
    .sort();
  if (prefixed.length > 1)
    throw new Error(
      `Several database connections are configured (${prefixed.join(", ")}). Set DATABASE_URL to choose one.`,
    );
  return prefixed[0]
    ? { name: prefixed[0], url: env[prefixed[0]]! }
    : undefined;
}

async function open(): Promise<Db> {
  const url = resolveDatabaseUrl()?.url;
  let engine: Engine;
  if (url) {
    // Queries never set a statement name, so they work through Supabase's
    // transaction-mode pooler, which does not support named prepared statements.
    const pool = new Pool(connectionConfig(url));
    // Without a listener, a dropped idle connection would crash the process.
    pool.on("error", (error) => console.error("Postgres pool error", error));
    engine = {
      async query(sql, params = []) {
        return (await pool.query(sql, params)).rows;
      },
      async exec(sql) {
        await pool.query(sql);
      },
    };
  } else {
    // An embedded database would silently lose data on serverless hosts.
    if (process.env.VERCEL || process.env.NODE_ENV === "production") {
      if (!process.env.PATCH_LOCAL_DB) {
        throw Object.assign(
          new Error(
            "No database configured. Connect Supabase to this Vercel project (it sets POSTGRES_URL) or set DATABASE_URL, then redeploy.",
          ),
          { code: "PATCH_NO_DATABASE" },
        );
      }
    }
    engine = await localEngine(process.env.PATCH_LOCAL_DB_DIR ?? ".data/db");
  }
  await ensureSchema(engine);
  return engine;
}

async function localEngine(dataDir?: string): Promise<Engine> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dataDir) await mkdir(dataDir, { recursive: true });
  const db = dataDir ? new PGlite(dataDir) : new PGlite();
  return {
    async query(sql, params = []) {
      return (await db.query(sql, params)).rows as never[];
    },
    async exec(sql) {
      await db.exec(sql);
    },
  };
}

/**
 * In-memory database with the schema applied, for tests. `before` runs first,
 * so a test can lay down an older schema and check the upgrade.
 */
export async function createMemoryDb(before?: string): Promise<Db> {
  const engine = await localEngine();
  if (before) await engine.exec(before);
  await ensureSchema(engine);
  return engine;
}
