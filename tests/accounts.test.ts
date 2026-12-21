import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import {
  buildCardCsv,
  changePassword,
  claimCard,
  confirmCardWritten,
  createSession,
  endSession,
  findProfileBySlug,
  generateCards,
  issueCardLink,
  leaseCardsForWriting,
  listCards,
  loginAdmin,
  loginOwner,
  readSession,
  releaseCards,
  resetPassword,
  resolveCard,
  updateProfile,
} from "../src/lib/accounts";
import {
  connectionConfig,
  createMemoryDb,
  SCHEMA_VERSION,
  type Db,
} from "../src/lib/db";
import { SUPABASE_ROOT_CA } from "../src/lib/supabase-ca";
import {
  CUSTOM_PAGE_SANDBOX,
  hashPassword,
  isSameOriginRequest,
  sessionCookie,
  verifyPassword,
} from "../src/lib/security";

const PASSWORD = "correct horse battery";

async function claimed(db: Db, slug = "ada") {
  const [card] = await generateCards(db, 1);
  await claimCard(db, {
    cardId: card.id,
    key: card.key,
    name: "Ada Lovelace",
    slug,
    password: PASSWORD,
  });
  return card;
}

async function rejects(
  promise: Promise<unknown>,
  status: number,
  message: RegExp,
) {
  await assert.rejects(
    promise,
    (error: { status?: number; message: string }) => {
      assert.equal(error.status, status);
      assert.match(error.message, message);
      return true;
    },
  );
}

test("database connections always verify TLS, using Supabase's CA for Supabase hosts", () => {
  const supabase = connectionConfig(
    "postgresql://postgres.ref:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=require&supa=base-pooler.x",
    "",
  );
  assert.ok(!supabase.connectionString!.includes("sslmode"));
  assert.ok(supabase.connectionString!.includes("supa=base-pooler.x"));
  assert.deepEqual(supabase.ssl, {
    rejectUnauthorized: true,
    ca: SUPABASE_ROOT_CA,
  });
  assert.deepEqual(
    connectionConfig(
      "postgresql://u:p@db.abcd.supabase.co:5432/postgres?sslmode=no-verify",
      "",
    ).ssl,
    { rejectUnauthorized: true, ca: SUPABASE_ROOT_CA },
  );
  assert.deepEqual(
    connectionConfig("postgresql://u:p@db.example.com/app", "").ssl,
    {
      rejectUnauthorized: true,
    },
  );
  assert.deepEqual(
    connectionConfig("postgresql://u:p@db.example.com/app", "-----BEGIN\\nX")
      .ssl,
    { rejectUnauthorized: true, ca: "-----BEGIN\nX" },
  );
  assert.equal(
    connectionConfig("postgresql://u:p@localhost:5432/app", "").ssl,
    false,
  );
});

test("Supabase's public API roles cannot read the tables", async () => {
  const db = await createMemoryDb();
  const rows = await db.query<{ relname: string; relrowsecurity: boolean }>(
    `SELECT relname, relrowsecurity FROM pg_class
     WHERE relname IN ('cards', 'profiles', 'sessions', 'login_failures') ORDER BY relname`,
  );
  assert.deepEqual(
    rows.map((row) => [row.relname, row.relrowsecurity]),
    [
      ["cards", true],
      ["login_failures", true],
      ["profiles", true],
      ["sessions", true],
    ],
  );
});

test("cards get sequential zero-padded numbers and secret one-time setup links", async () => {
  const db = await createMemoryDb();
  const first = await generateCards(db, 3);
  const second = await generateCards(db, 2);
  assert.deepEqual(
    [...first, ...second].map((card) => card.id),
    ["000001", "000002", "000003", "000004", "000005"],
  );
  assert.equal(new Set(first.map((card) => card.key)).size, 3);
  assert.ok(first.every((card) => card.key.length >= 22));
  const csv = buildCardCsv("https://www.joinpatch.org", [...first].reverse());
  assert.ok(
    csv.startsWith(
      `card_id,url\r\n"000001","https://www.joinpatch.org/nfc/000001/${first[0].key}"`,
    ),
  );
  await rejects(generateCards(db, 0), 400, /between 1 and 500/);
  await rejects(generateCards(db, 501), 400, /between 1 and 500/);
  const rows = await db.query<{ claim_hash: string }>(
    "SELECT claim_hash FROM cards",
  );
  assert.ok(
    rows.every((row) => !first.some((card) => card.key === row.claim_hash)),
  );
});

test("a card is set up once, with its secret, and then always opens the profile", async () => {
  const db = await createMemoryDb();
  const [card, other] = await generateCards(db, 2);
  assert.deepEqual(await resolveCard(db, card.id), { kind: "unclaimed" });
  assert.deepEqual(await resolveCard(db, card.id, "guess"), {
    kind: "unclaimed",
  });
  assert.deepEqual(await resolveCard(db, card.id, other.key), {
    kind: "unclaimed",
  });
  assert.deepEqual(await resolveCard(db, card.id, card.key), { kind: "setup" });
  assert.deepEqual(await resolveCard(db, "999999"), { kind: "missing" });
  assert.deepEqual(await resolveCard(db, "../etc"), { kind: "missing" });

  await rejects(
    claimCard(db, {
      cardId: card.id,
      key: "guess",
      name: "Eve",
      slug: "eve",
      password: PASSWORD,
    }),
    409,
    /already been set up|replaced/,
  );
  await rejects(
    claimCard(db, {
      cardId: card.id,
      key: card.key,
      name: "Ada",
      slug: "ada",
      password: "short",
    }),
    400,
    /at least 10/,
  );
  await claimCard(db, {
    cardId: card.id,
    key: card.key,
    name: "Ada",
    slug: "ada",
    password: PASSWORD,
  });
  assert.deepEqual(await resolveCard(db, card.id, card.key), {
    kind: "profile",
    slug: "ada",
  });
  assert.deepEqual(await resolveCard(db, card.id), {
    kind: "profile",
    slug: "ada",
  });
  await rejects(
    claimCard(db, {
      cardId: card.id,
      key: card.key,
      name: "Eve",
      slug: "eve",
      password: PASSWORD,
    }),
    409,
    /already been set up/,
  );

  // A taken address leaves the second card unclaimed and its link usable.
  await rejects(
    claimCard(db, {
      cardId: other.id,
      key: other.key,
      name: "Ada 2",
      slug: "ada",
      password: PASSWORD,
    }),
    409,
    /already taken/,
  );
  assert.deepEqual(await resolveCard(db, other.id, other.key), {
    kind: "setup",
  });
});

test("owners sign in by address or card number, and repeated failures lock the account", async () => {
  const db = await createMemoryDb();
  const card = await claimed(db);
  const byAddress = await loginOwner(db, "Ada", PASSWORD);
  assert.equal(byAddress.cardId, card.id);
  assert.equal((await loginOwner(db, card.id, PASSWORD)).cardId, card.id);
  assert.equal(
    (await loginOwner(db, "https://www.joinpatch.org/profile/ada", PASSWORD))
      .cardId,
    card.id,
  );
  await rejects(loginOwner(db, "nobody", PASSWORD), 401, /isn't right/);
  for (let i = 0; i < 10; i++)
    await rejects(
      loginOwner(db, "ada", "wrong password!", "203.0.113.9"),
      401,
      /isn't right/,
    );
  await rejects(
    loginOwner(db, "ada", PASSWORD, "203.0.113.9"),
    429,
    /Too many attempts/,
  );
  // Someone else's failed guesses don't lock the owner out.
  assert.equal(
    (await loginOwner(db, "ada", PASSWORD, "198.51.100.4")).cardId,
    card.id,
  );
});

test("parallel guesses cannot exceed the attempt limit", async () => {
  const db = await createMemoryDb();
  await claimed(db);
  const results = await Promise.allSettled(
    Array.from({ length: 30 }, () =>
      loginOwner(db, "ada", "wrong password!", "203.0.113.9"),
    ),
  );
  const statuses = results.map(
    (result) => (result as PromiseRejectedResult).reason.status,
  );
  assert.equal(statuses.filter((status) => status === 401).length, 10);
  assert.equal(statuses.filter((status) => status === 429).length, 20);
});

test("guesses spread across many addresses still lock the account", async () => {
  const db = await createMemoryDb();
  await claimed(db);
  for (let i = 0; i < 50; i++)
    await rejects(
      loginOwner(db, "ada", "wrong password!", `203.0.113.${i}`),
      401,
      /isn't right/,
    );
  await rejects(
    loginOwner(db, "ada", PASSWORD, "198.51.100.4"),
    429,
    /Too many attempts/,
  );
});

test("sessions are role-specific, expire, and end on sign-out", async () => {
  const db = await createMemoryDb();
  const card = await claimed(db);
  const owner = await createSession(db, "owner", card.id);
  assert.deepEqual(await readSession(db, owner, "owner"), { cardId: card.id });
  assert.equal(await readSession(db, owner, "admin"), undefined);
  assert.equal(await readSession(db, undefined, "owner"), undefined);
  assert.equal(await readSession(db, "forged", "owner"), undefined);
  const stored = await db.query<{ token_hash: string }>(
    "SELECT token_hash FROM sessions",
  );
  assert.ok(stored.every((row) => row.token_hash !== owner));
  await db.query(
    "UPDATE sessions SET expires_at = now() - interval '1 second'",
  );
  assert.equal(await readSession(db, owner, "owner"), undefined);
  const again = await createSession(db, "owner", card.id);
  await endSession(db, again);
  assert.equal(await readSession(db, again, "owner"), undefined);
});

test("owners can only edit their own profile, including custom HTML", async () => {
  const db = await createMemoryDb();
  const ada = await claimed(db, "ada");
  await claimed(db, "grace");
  const current = (await findProfileBySlug(db, "ada"))!;
  const saved = await updateProfile(db, ada.id, {
    profile: {
      ...current.profile,
      id: "000002",
      slug: "ada-l",
      role: "Analyst",
    },
    customHtml: "<h1>Hi</h1><script>document.title='x'</script>",
    useCustomHtml: true,
  });
  assert.equal(saved.profile.id, ada.id);
  assert.equal(saved.profile.slug, "ada-l");
  assert.equal((await findProfileBySlug(db, "grace"))!.profile.role, "");
  assert.equal((await findProfileBySlug(db, "ada-l"))!.useCustomHtml, true);
  assert.equal(await findProfileBySlug(db, "ada"), undefined);
  assert.deepEqual(await resolveCard(db, ada.id), {
    kind: "profile",
    slug: "ada-l",
  });

  await rejects(
    updateProfile(db, ada.id, { profile: { ...saved.profile, slug: "grace" } }),
    409,
    /already taken/,
  );
  await rejects(
    updateProfile(db, ada.id, {
      profile: saved.profile,
      customHtml: " ",
      useCustomHtml: true,
    }),
    400,
    /Add some HTML/,
  );
  await rejects(
    updateProfile(db, ada.id, {
      profile: saved.profile,
      customHtml: "x".repeat(200_001),
    }),
    400,
    /under 200,000/,
  );
  await rejects(
    updateProfile(db, ada.id, {
      profile: { ...saved.profile, website: "javascript:alert(1)" },
    }),
    400,
    /http/,
  );
});

test("admins replace setup links and issue one-time reset links", async () => {
  const db = await createMemoryDb();
  const [waiting] = await generateCards(db, 1);
  const replaced = await issueCardLink(db, waiting.id);
  assert.equal(replaced.kind, "setup");
  assert.deepEqual(await resolveCard(db, waiting.id, waiting.key), {
    kind: "unclaimed",
  });
  assert.deepEqual(await resolveCard(db, waiting.id, replaced.key), {
    kind: "setup",
  });

  const card = await claimed(db);
  const session = await createSession(db, "owner", card.id);
  // The consumed setup key printed on the card cannot reset the password.
  await rejects(
    resetPassword(db, {
      cardId: card.id,
      key: card.key,
      password: "a new password",
    }),
    410,
    /expired or was already used/,
  );
  const reset = await issueCardLink(db, card.id);
  assert.equal(reset.kind, "reset");
  assert.deepEqual(await resolveCard(db, card.id, reset.key), {
    kind: "reset",
    slug: "ada",
  });
  await resetPassword(db, {
    cardId: card.id,
    key: reset.key,
    password: "a new password",
  });
  assert.equal(await readSession(db, session, "owner"), undefined);
  assert.equal((await loginOwner(db, "ada", "a new password")).cardId, card.id);
  await rejects(
    resetPassword(db, {
      cardId: card.id,
      key: reset.key,
      password: "another password",
    }),
    410,
    /already used/,
  );
  const expired = await issueCardLink(db, card.id);
  await db.query(
    "UPDATE cards SET reset_expires_at = now() - interval '1 second'",
  );
  assert.deepEqual(await resolveCard(db, card.id, expired.key), {
    kind: "profile",
    slug: "ada",
  });
  await rejects(issueCardLink(db, "999999"), 404, /Unknown card/);

  const listed = await listCards(db);
  assert.deepEqual(
    listed.map((row) => [row.id, row.status, row.slug]),
    [
      ["000002", "claimed", "ada"],
      ["000001", "unclaimed", null],
    ],
  );
});

test("changing a password checks the old one and signs out other devices", async () => {
  const db = await createMemoryDb();
  const card = await claimed(db);
  const here = await createSession(db, "owner", card.id);
  const elsewhere = await createSession(db, "owner", card.id);
  await rejects(
    changePassword(db, card.id, here, "wrong password", "a new password"),
    401,
    /current password/,
  );
  const reset = await issueCardLink(db, card.id);
  await changePassword(db, card.id, here, PASSWORD, "a new password");
  assert.ok(await readSession(db, here, "owner"));
  assert.equal(await readSession(db, elsewhere, "owner"), undefined);
  // An outstanding reset link stops working once the password changes.
  assert.deepEqual(await resolveCard(db, card.id, reset.key), {
    kind: "profile",
    slug: "ada",
  });
});

test("profile addresses can't look like card numbers", async () => {
  const db = await createMemoryDb();
  const [card] = await generateCards(db, 1);
  await rejects(
    claimCard(db, {
      cardId: card.id,
      key: card.key,
      name: "Num",
      slug: "000002",
      password: PASSWORD,
    }),
    400,
    /not only numbers/,
  );
});

test("admin sign-in needs a strong configured password and is rate limited", async () => {
  const db = await createMemoryDb();
  await rejects(loginAdmin(db, "x", undefined), 503, /turned off/);
  await rejects(loginAdmin(db, "short", "short"), 503, /16\+ characters/);
  const secret = "a long admin password";
  const token = await loginAdmin(db, secret, secret);
  assert.deepEqual(await readSession(db, token, "admin"), { cardId: null });
  for (let i = 0; i < 10; i++)
    await rejects(loginAdmin(db, "nope", secret), 401, /isn't right/);
  await rejects(loginAdmin(db, secret, secret), 429, /Too many attempts/);
});

test("the card programmer app signs in with the admin password but gets only a device session", async () => {
  const db = await createMemoryDb();
  const secret = "a long admin password";
  const device = await loginAdmin(db, secret, secret, "1.2.3.4", "device");
  assert.deepEqual(await readSession(db, device, "device"), { cardId: null });
  assert.equal(await readSession(db, device, "admin"), undefined);
  const admin = await loginAdmin(db, secret, secret);
  assert.equal(await readSession(db, admin, "device"), undefined);
  // Both share the admin password's attempt limit.
  for (let i = 0; i < 10; i++)
    await rejects(
      loginAdmin(db, "nope", secret, "1.2.3.4", "device"),
      401,
      /isn't right/,
    );
  await rejects(
    loginAdmin(db, secret, secret, "1.2.3.4"),
    429,
    /Too many attempts/,
  );
});

test("the app gets the next card links in order and each one goes to one phone at a time", async () => {
  const db = await createMemoryDb();
  const [csv] = await generateCards(db, 1);
  const first = await leaseCardsForWriting(db, 3);
  assert.deepEqual(
    first.map((card) => card.id),
    ["000002", "000003", "000004"],
  );
  for (const card of first) assert.match(card.key, /^[A-Za-z0-9_-]{22}$/);
  // A second phone never gets links the first phone holds, or CSV/admin cards.
  const second = await leaseCardsForWriting(db, 2);
  assert.deepEqual(
    second.map((card) => card.id),
    ["000005", "000006"],
  );
  assert.ok(![...first, ...second].some((card) => card.id === csv.id));
  await rejects(leaseCardsForWriting(db, 0), 400, /between 1 and 20/);
  await rejects(leaseCardsForWriting(db, 21), 400, /between 1 and 20/);
});

test("a written card works with its link; unwritten links are rotated and reused", async () => {
  const db = await createMemoryDb();
  const [a, b, c] = await leaseCardsForWriting(db, 3);
  await confirmCardWritten(db, a);
  await confirmCardWritten(db, a); // retries after a lost response are fine
  assert.deepEqual(await resolveCard(db, a.id, a.key), { kind: "setup" });
  // The phone gives back b and c; the next lease reuses those numbers with new keys.
  await releaseCards(db, [b, c]);
  const again = await leaseCardsForWriting(db, 3);
  assert.deepEqual(
    again.map((card) => card.id),
    [b.id, c.id, "000004"],
  );
  assert.notEqual(again[0].key, b.key);
  assert.deepEqual(await resolveCard(db, b.id, b.key), { kind: "unclaimed" });
  assert.deepEqual(await resolveCard(db, b.id, again[0].key), {
    kind: "setup",
  });
  // The old phone's late confirmation for b is refused, so it knows to rewrite.
  await rejects(confirmCardWritten(db, b), 409, /Rewrite this card/);
  // Written cards are never handed out again, even after their lease ends.
  await db.query("UPDATE cards SET lease_until = now() - interval '1 second'");
  const later = await leaseCardsForWriting(db, 2);
  assert.ok(!later.some((card) => card.id === a.id));
  // Releasing can't rotate a written card or someone else's link.
  await releaseCards(db, [a, { id: c.id, key: "wrong" }]);
  assert.deepEqual(await resolveCard(db, a.id, a.key), { kind: "setup" });
  await rejects(
    confirmCardWritten(db, { id: "nope", key: "x" }),
    404,
    /Unknown/,
  );
});

test("written status shows in the admin list and a replaced link clears it", async () => {
  const db = await createMemoryDb();
  const [card] = await leaseCardsForWriting(db, 1);
  await confirmCardWritten(db, card);
  assert.equal((await listCards(db))[0].written, true);
  await issueCardLink(db, card.id);
  assert.equal((await listCards(db))[0].written, false);
  // A link issued from the admin page is never rotated by the app.
  await db.query("UPDATE cards SET lease_until = now() - interval '1 second'");
  const next = await leaseCardsForWriting(db, 1);
  assert.equal(next[0].id, "000002");
});

test("claimed cards are never leased or released, and a late confirmation is accepted", async () => {
  const db = await createMemoryDb();
  const [card] = await leaseCardsForWriting(db, 1);
  await claimCard(db, {
    cardId: card.id,
    key: card.key,
    name: "Ada Lovelace",
    slug: "ada",
    password: PASSWORD,
  });
  await confirmCardWritten(db, card);
  assert.equal((await listCards(db))[0].written, true);
  await releaseCards(db, [card]);
  await db.query("UPDATE cards SET lease_until = now() - interval '1 second'");
  const [next] = await leaseCardsForWriting(db, 1);
  assert.equal(next.id, "000002");
  assert.deepEqual(await resolveCard(db, card.id), {
    kind: "profile",
    slug: "ada",
  });
});

test("a version 1 database upgrades in place and keeps its cards and sessions", async () => {
  const db = await createMemoryDb(`
    CREATE TABLE patch_schema (version integer NOT NULL);
    INSERT INTO patch_schema VALUES (1);
    CREATE SEQUENCE card_number_seq;
    CREATE TABLE cards (
      id text PRIMARY KEY,
      status text NOT NULL DEFAULT 'unclaimed' CHECK (status IN ('unclaimed', 'claimed')),
      claim_hash text, reset_hash text, reset_expires_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(), claimed_at timestamptz
    );
    CREATE TABLE sessions (
      token_hash text PRIMARY KEY,
      role text NOT NULL CHECK (role IN ('owner', 'admin')),
      card_id text REFERENCES cards (id) ON DELETE CASCADE,
      expires_at timestamptz NOT NULL
    );
    SELECT setval('card_number_seq', 1);
    INSERT INTO cards (id, claim_hash) VALUES ('000001', 'old');
    INSERT INTO sessions VALUES ('t', 'admin', NULL, now() + interval '1 hour');
  `);
  const [{ version }] = await db.query<{ version: number }>(
    "SELECT max(version) AS version FROM patch_schema",
  );
  assert.equal(version, SCHEMA_VERSION);
  const [old] = await listCards(db);
  assert.deepEqual([old.id, old.written], ["000001", false]);
  assert.equal((await db.query("SELECT 1 FROM sessions")).length, 1);
  // Cards from before the app existed keep their links; new ones follow on.
  const [next] = await leaseCardsForWriting(db, 1);
  assert.equal(next.id, "000002");
  assert.ok(await createSession(db, "device", null));
  await assert.rejects(
    db.query("INSERT INTO sessions VALUES ('x', 'root', NULL, now())"),
  );
});

test("passwords are salted scrypt hashes", async () => {
  const one = await hashPassword(PASSWORD);
  const two = await hashPassword(PASSWORD);
  assert.notEqual(one, two);
  assert.ok(one.startsWith("scrypt$32768$8$1$"));
  assert.equal(await verifyPassword(PASSWORD, one), true);
  assert.equal(await verifyPassword("wrong", one), false);
  assert.equal(await verifyPassword(PASSWORD, "garbage"), false);
});

test("only same-origin requests may change anything", () => {
  const request = (headers: Record<string, string>) =>
    new Request("https://patch.example/studio/api/profile", {
      method: "PUT",
      headers,
    });
  assert.equal(
    isSameOriginRequest(request({ "sec-fetch-site": "same-origin" })),
    true,
  );
  for (const site of ["same-site", "cross-site", "none"])
    assert.equal(
      isSameOriginRequest(request({ "sec-fetch-site": site })),
      false,
    );
  // Sandboxed custom pages have an opaque origin.
  assert.equal(isSameOriginRequest(request({ origin: "null" })), false);
  assert.equal(
    isSameOriginRequest(request({ origin: "https://evil.example" })),
    false,
  );
  assert.equal(
    isSameOriginRequest(request({ origin: "https://patch.example" })),
    true,
  );
  assert.equal(
    isSameOriginRequest(request({ origin: "https://www.joinpatch.org" })),
    true,
  );
  assert.equal(isSameOriginRequest(request({})), false);
});

test("custom pages never share Patch's origin", () => {
  assert.ok(CUSTOM_PAGE_SANDBOX.includes("allow-scripts"));
  assert.ok(!CUSTOM_PAGE_SANDBOX.includes("allow-same-origin"));
  assert.ok(
    !/allow-top-navigation(?!-by-user-activation)/.test(CUSTOM_PAGE_SANDBOX),
  );
});

test("session cookies are HttpOnly and pinned to the host with __Host- in production", () => {
  const cookie = sessionCookie("patch_owner", "token", 60, "lax");
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.path, "/");
  assert.ok(!("domain" in cookie));
  const output = execFileSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "--input-type=module",
      "-e",
      "const m = await import('./src/lib/security.ts'); console.log(JSON.stringify([m.OWNER_COOKIE, m.ADMIN_COOKIE, m.sessionCookie(m.ADMIN_COOKIE, 'v', 1, 'strict')]));",
    ],
    { env: { ...process.env, NODE_ENV: "production" }, encoding: "utf8" },
  );
  const [owner, admin, adminCookie] = JSON.parse(output);
  assert.equal(owner, "__Host-patch_owner");
  assert.equal(admin, "__Host-patch_admin");
  assert.deepEqual(adminCookie, {
    name: "__Host-patch_admin",
    value: "v",
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/",
    maxAge: 1,
  });
});
