import assert from "node:assert/strict";
import test from "node:test";
import {
  createMemoryDb,
  resolveDatabaseUrl,
  SCHEMA_VERSION,
} from "../src/lib/db";
import {
  checkDatabase,
  databaseRegion,
  describeDatabaseError,
} from "../src/lib/db-health";

test("the Supabase integration's variables are found, including with a custom prefix", () => {
  assert.equal(resolveDatabaseUrl({}), undefined);
  assert.deepEqual(resolveDatabaseUrl({ POSTGRES_URL: "postgres://a" }), {
    name: "POSTGRES_URL",
    url: "postgres://a",
  });
  assert.equal(
    resolveDatabaseUrl({
      DATABASE_URL: "postgres://d",
      POSTGRES_URL: "postgres://a",
    })?.name,
    "DATABASE_URL",
  );
  assert.deepEqual(
    resolveDatabaseUrl({
      SUPABASE_POSTGRES_URL: "postgres://p",
      SUPABASE_POSTGRES_URL_NON_POOLING: "postgres://direct",
      SUPABASE_POSTGRES_PRISMA_URL: "postgres://prisma",
    }),
    { name: "SUPABASE_POSTGRES_URL", url: "postgres://p" },
  );
  assert.throws(
    () => resolveDatabaseUrl({ A_POSTGRES_URL: "x", B_POSTGRES_URL: "y" }),
    /Several database connections/,
  );
});

test("the health check reports non-secret configuration facts", async () => {
  const db = await createMemoryDb();
  const health = await checkDatabase(async () => db);
  assert.equal(health.ok, true);
  if (health.ok) {
    assert.equal(health.schemaVersion, SCHEMA_VERSION);
    assert.equal(health.rowLevelSecurity, true);
    assert.equal(health.publicApiAccess, false);
  }
  const failed = await checkDatabase(async () => {
    throw Object.assign(new Error("nope"), { code: "PATCH_NO_DATABASE" });
  });
  assert.equal(failed.ok ? null : failed.problem, "not_configured");
});

test("connection failures are grouped into safe categories", () => {
  for (const [error, problem] of [
    [{ code: "SELF_SIGNED_CERT_IN_CHAIN" }, "tls"],
    [{ code: "ERR_TLS_CERT_ALTNAME_INVALID" }, "tls"],
    [{ code: "28P01" }, "authentication"],
    [
      {
        code: "XX000",
        message: "(ENOTFOUND) tenant/user postgres.x not found",
      },
      "authentication",
    ],
    [{ code: "ENOTFOUND" }, "unreachable"],
    [
      { message: "Connection terminated due to connection timeout" },
      "unreachable",
    ],
    [{ code: "42P01" }, "error"],
  ] as const)
    assert.equal(describeDatabaseError(error), problem);
  assert.equal(
    databaseRegion(
      "postgresql://u:p@aws-1-eu-west-1.pooler.supabase.com:6543/postgres",
    ),
    "eu-west-1",
  );
  assert.equal(
    databaseRegion("postgresql://u:p@db.abc.supabase.co:5432/postgres"),
    null,
  );
  assert.equal(databaseRegion("not a url"), null);
});
