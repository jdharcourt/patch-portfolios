import type { Db } from "./db";
import { blankProfile, validateProfile, type Profile } from "./profiles";
import {
  hashPassword,
  newToken,
  secretsMatch,
  sha256,
  validatePassword,
  verifyPassword,
} from "./security";

/** An error whose message is safe to show to the person using the site. */
export class UserError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export const CUSTOM_HTML_MAX = 200_000;
export const OWNER_SESSION_DAYS = 30;
export const ADMIN_SESSION_HOURS = 12;
export const DEVICE_SESSION_HOURS = 12;
const RESET_LINK_HOURS = 72;
// How long a phone holds a card link before it can be handed to another phone.
const LEASE_MINUTES = 30;
const MAX_FAILURES = 10;
const MAX_ACCOUNT_FAILURES = 50;
const FAILURE_WINDOW = "15 minutes";

export function isCardId(value: string): boolean {
  return /^\d{6,9}$/.test(value);
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "23505";
}

function checkPassword(password: string): string {
  try {
    return validatePassword(password);
  } catch (error) {
    throw new UserError((error as Error).message);
  }
}

export function cardUrl(origin: string, id: string, key?: string): string {
  return `${origin}/nfc/${id}${key ? `/${key}` : ""}`;
}

function csvCell(value: string): string {
  // Keep spreadsheet formulas inert; card IDs stay literal digit strings.
  const safe = /^[=+\-@\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildCardCsv(
  origin: string,
  cards: { id: string; key: string }[],
): string {
  const rows = [...cards].sort((a, b) => Number(a.id) - Number(b.id));
  return (
    [
      "card_id,url",
      ...rows.map((card) =>
        [card.id, cardUrl(origin, card.id, card.key)].map(csvCell).join(","),
      ),
    ].join("\r\n") + "\r\n"
  );
}

// ---------- Cards ----------

export async function generateCards(
  db: Db,
  count: number,
  via: "csv" | "app" = "csv",
): Promise<{ id: string; key: string }[]> {
  if (!Number.isInteger(count) || count < 1 || count > 500)
    throw new UserError("Generate between 1 and 500 cards at a time.");
  const keys = Array.from({ length: count }, () => newToken(16));
  const byHash = new Map(keys.map((key) => [sha256(key), key]));
  const rows = await db.query<{ id: string; claim_hash: string }>(
    `INSERT INTO cards (id, claim_hash, link_issued_via, lease_until)
     SELECT lpad(n::text, greatest(6, length(n::text)), '0'), h, $2,
            CASE WHEN $2 = 'app' THEN now() + interval '${LEASE_MINUTES} minutes' END
     FROM (SELECT nextval('card_number_seq') AS n, h FROM unnest($1::text[]) AS h) AS t
     RETURNING id, claim_hash`,
    [[...byHash.keys()], via],
  );
  return rows
    .map((row) => ({ id: row.id, key: byHash.get(row.claim_hash)! }))
    .sort((a, b) => Number(a.id) - Number(b.id));
}

export type CardSummary = {
  id: string;
  status: "unclaimed" | "claimed";
  written: boolean;
  createdAt: string;
  claimedAt: string | null;
  slug: string | null;
  name: string | null;
};

export async function listCards(db: Db): Promise<CardSummary[]> {
  const rows = await db.query<{
    id: string;
    status: "unclaimed" | "claimed";
    written: boolean;
    created_at: Date;
    claimed_at: Date | null;
    slug: string | null;
    name: string | null;
  }>(
    `SELECT c.id, c.status, c.written_at IS NOT NULL AS written, c.created_at,
            c.claimed_at, p.slug, p.data->>'name' AS name
     FROM cards c LEFT JOIN profiles p ON p.card_id = c.id
     ORDER BY c.id::bigint DESC LIMIT 1000`,
  );
  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    written: row.written,
    createdAt: new Date(row.created_at).toISOString(),
    claimedAt: row.claimed_at ? new Date(row.claimed_at).toISOString() : null,
    slug: row.slug,
    name: row.name,
  }));
}

/**
 * Unclaimed cards get a replacement setup link (the old one stops working, so
 * the card must be rewritten). Claimed cards get a one-time password reset link
 * that is never written to the card.
 */
export async function issueCardLink(
  db: Db,
  id: string,
): Promise<{ id: string; key: string; kind: "setup" | "reset" }> {
  if (!isCardId(id)) throw new UserError("Unknown card.", 404);
  const key = newToken(16);
  const rows = await db.query<{ status: "unclaimed" | "claimed" }>(
    `UPDATE cards SET
       claim_hash = CASE WHEN status = 'unclaimed' THEN $2 ELSE claim_hash END,
       reset_hash = CASE WHEN status = 'claimed' THEN $2 ELSE reset_hash END,
       reset_expires_at = CASE WHEN status = 'claimed'
         THEN now() + interval '${RESET_LINK_HOURS} hours' ELSE reset_expires_at END,
       link_issued_via = CASE WHEN status = 'unclaimed' THEN 'admin' ELSE link_issued_via END,
       written_at = CASE WHEN status = 'unclaimed' THEN NULL ELSE written_at END,
       lease_until = CASE WHEN status = 'unclaimed' THEN NULL ELSE lease_until END
     WHERE id = $1 RETURNING status`,
    [id, sha256(key)],
  );
  if (!rows[0]) throw new UserError("Unknown card.", 404);
  return { id, key, kind: rows[0].status === "unclaimed" ? "setup" : "reset" };
}

// ---------- Programming cards from the iOS app ----------

export type LeasedCard = { id: string; key: string };

/**
 * Hands the app the next card links to write, in card-number order. It first
 * reuses links the app was given earlier but never confirmed writing (their
 * key is rotated, which is safe because no card carries them); then it creates
 * new cards. Each link is leased to one phone so two phones never share one.
 */
export async function leaseCardsForWriting(
  db: Db,
  count: number,
): Promise<LeasedCard[]> {
  if (!Number.isInteger(count) || count < 1 || count > 20)
    throw new UserError("Ask for between 1 and 20 cards at a time.");
  const keys = Array.from({ length: count }, () => newToken(16));
  const byHash = new Map(keys.map((key) => [sha256(key), key]));
  const reused = await db.query<{ id: string; claim_hash: string }>(
    `WITH locked AS (
       SELECT id FROM cards
       WHERE status = 'unclaimed' AND written_at IS NULL
         AND link_issued_via = 'app' AND lease_until < now()
       ORDER BY id::bigint LIMIT $1 FOR UPDATE SKIP LOCKED
     ), numbered AS (
       SELECT id, row_number() OVER (ORDER BY id::bigint) AS rn FROM locked
     ), fresh AS (
       SELECT h, rn FROM unnest($2::text[]) WITH ORDINALITY AS k(h, rn)
     )
     UPDATE cards c
     SET claim_hash = fresh.h, lease_until = now() + interval '${LEASE_MINUTES} minutes'
     FROM numbered JOIN fresh USING (rn)
     WHERE c.id = numbered.id
     RETURNING c.id, c.claim_hash`,
    [count, [...byHash.keys()]],
  );
  const cards = reused.map((row) => ({
    id: row.id,
    key: byHash.get(row.claim_hash)!,
  }));
  if (cards.length < count)
    cards.push(...(await generateCards(db, count - cards.length, "app")));
  return cards.sort((a, b) => Number(a.id) - Number(b.id));
}

/**
 * Confirms a card was written. Only the current link counts, so a phone whose
 * lease lapsed (and whose link was handed to another phone) learns it must
 * rewrite that card. A card set up before the confirmation arrives is fine:
 * set-up cards open their profile whatever link they carry.
 */
export async function confirmCardWritten(
  db: Db,
  card: LeasedCard,
): Promise<void> {
  if (!isCardId(card.id) || !card.key)
    throw new UserError("Unknown card.", 404);
  const rows = await db.query(
    `UPDATE cards SET written_at = coalesce(written_at, now()), lease_until = NULL
     WHERE id = $1 AND (status = 'claimed' OR claim_hash = $2)
     RETURNING id`,
    [card.id, sha256(card.key)],
  );
  if (!rows[0])
    throw new UserError(
      `Card ${card.id}'s link was replaced before this write was confirmed. Rewrite this card.`,
      409,
    );
}

/** Gives back links a phone fetched but didn't write, so they're reused next. */
export async function releaseCards(db: Db, cards: LeasedCard[]): Promise<void> {
  const valid = cards.filter((card) => isCardId(card.id) && card.key);
  if (valid.length === 0) return;
  await db.query(
    `UPDATE cards SET lease_until = now() - interval '1 second'
     FROM unnest($1::text[], $2::text[]) AS r(id, h)
     WHERE cards.id = r.id AND cards.claim_hash = r.h
       AND cards.written_at IS NULL AND cards.link_issued_via = 'app'`,
    [valid.map((card) => card.id), valid.map((card) => sha256(card.key))],
  );
}

export type CardState =
  | { kind: "missing" }
  | { kind: "unclaimed" }
  | { kind: "setup" }
  | { kind: "reset"; slug: string }
  | { kind: "profile"; slug: string };

/** What a tap on /nfc/<id>[/<key>] should do. */
export async function resolveCard(
  db: Db,
  id: string,
  key?: string,
): Promise<CardState> {
  if (!isCardId(id)) return { kind: "missing" };
  const [card] = await db.query<{
    status: string;
    claim_hash: string | null;
    reset_hash: string | null;
    reset_valid: boolean;
    slug: string | null;
  }>(
    `SELECT c.status, c.claim_hash, c.reset_hash,
            coalesce(c.reset_expires_at > now(), false) AS reset_valid, p.slug
     FROM cards c LEFT JOIN profiles p ON p.card_id = c.id WHERE c.id = $1`,
    [id],
  );
  if (!card) return { kind: "missing" };
  const hash = key ? sha256(key) : "";
  if (card.status === "claimed" && card.slug) {
    if (
      key &&
      card.reset_hash &&
      card.reset_valid &&
      secretsMatch(hash, card.reset_hash)
    )
      return { kind: "reset", slug: card.slug };
    return { kind: "profile", slug: card.slug };
  }
  if (key && card.claim_hash && secretsMatch(hash, card.claim_hash))
    return { kind: "setup" };
  return { kind: "unclaimed" };
}

export async function claimCard(
  db: Db,
  input: {
    cardId: string;
    key: string;
    name: string;
    slug: string;
    password: string;
  },
): Promise<string> {
  if (!isCardId(input.cardId) || !input.key)
    throw new UserError("This setup link isn't valid.", 404);
  let profile: Profile;
  try {
    profile = blankProfile(input.cardId, input.slug, input.name);
  } catch (error) {
    throw new UserError(friendlyValidation(error));
  }
  const keyHash = sha256(input.key);
  // Check the key before the deliberately slow password hash.
  const [open] = await db.query(
    "SELECT 1 FROM cards WHERE id = $1 AND status = 'unclaimed' AND claim_hash = $2",
    [input.cardId, keyHash],
  );
  if (!open)
    throw new UserError(
      "This card has already been set up, or this setup link has been replaced.",
      409,
    );
  const passwordHash = await hashPassword(checkPassword(input.password));
  try {
    // One statement: the card is consumed only if the profile is created.
    const rows = await db.query<{ card_id: string }>(
      `WITH c AS (
         UPDATE cards SET status = 'claimed', claim_hash = NULL, claimed_at = now()
         WHERE id = $1 AND status = 'unclaimed' AND claim_hash = $2
         RETURNING id
       )
       INSERT INTO profiles (card_id, slug, password_hash, data)
       SELECT id, $3, $4, $5::jsonb FROM c RETURNING card_id`,
      [
        input.cardId,
        keyHash,
        profile.slug,
        passwordHash,
        JSON.stringify(profile),
      ],
    );
    if (!rows[0])
      throw new UserError(
        "This card has already been set up, or this setup link has been replaced.",
        409,
      );
    return rows[0].card_id;
  } catch (error) {
    if (isUniqueViolation(error))
      throw new UserError(
        "That profile address is already taken. Try another.",
        409,
      );
    throw error;
  }
}

export async function resetPassword(
  db: Db,
  input: { cardId: string; key: string; password: string },
): Promise<string> {
  if (!isCardId(input.cardId) || !input.key)
    throw new UserError("This reset link isn't valid.", 404);
  const keyHash = sha256(input.key);
  const expired = new UserError(
    "This reset link has expired or was already used.",
    410,
  );
  const [open] = await db.query(
    `SELECT 1 FROM cards WHERE id = $1 AND status = 'claimed'
       AND reset_hash = $2 AND reset_expires_at > now()`,
    [input.cardId, keyHash],
  );
  if (!open) throw expired;
  const passwordHash = await hashPassword(checkPassword(input.password));
  const rows = await db.query<{ card_id: string }>(
    `WITH c AS (
       UPDATE cards SET reset_hash = NULL, reset_expires_at = NULL
       WHERE id = $1 AND status = 'claimed' AND reset_hash = $2 AND reset_expires_at > now()
       RETURNING id
     ), s AS (
       DELETE FROM sessions WHERE card_id IN (SELECT id FROM c)
     )
     UPDATE profiles SET password_hash = $3, updated_at = now()
     WHERE card_id IN (SELECT id FROM c) RETURNING card_id`,
    [input.cardId, keyHash, passwordHash],
  );
  if (!rows[0]) throw expired;
  await db.query(
    "DELETE FROM login_failures WHERE account = $1 OR account LIKE $1 || '|%'",
    [`owner:${input.cardId}`],
  );
  return rows[0].card_id;
}

// ---------- Profiles ----------

export type StoredProfile = {
  profile: Profile;
  customHtml: string;
  useCustomHtml: boolean;
};

type ProfileRow = {
  card_id: string;
  slug: string;
  data: Record<string, unknown>;
  custom_html: string;
  use_custom_html: boolean;
};

function toStored(row: ProfileRow): StoredProfile {
  return {
    profile: validateProfile({ ...row.data, id: row.card_id, slug: row.slug }),
    customHtml: row.custom_html,
    useCustomHtml: row.use_custom_html,
  };
}

export async function findProfileBySlug(
  db: Db,
  slug: string,
): Promise<StoredProfile | undefined> {
  if (!/^[a-z0-9-]{1,64}$/.test(slug)) return undefined;
  const [row] = await db.query<ProfileRow>(
    "SELECT card_id, slug, data, custom_html, use_custom_html FROM profiles WHERE slug = $1",
    [slug],
  );
  return row && toStored(row);
}

export async function findProfileByCard(
  db: Db,
  cardId: string,
): Promise<StoredProfile | undefined> {
  const [row] = await db.query<ProfileRow>(
    "SELECT card_id, slug, data, custom_html, use_custom_html FROM profiles WHERE card_id = $1",
    [cardId],
  );
  return row && toStored(row);
}

function friendlyValidation(error: unknown): string {
  const message = (error as Error).message;
  if (message.startsWith("slug"))
    return "Profile addresses use lowercase letters, numbers and single hyphens (not only numbers), and some names are reserved.";
  return message.charAt(0).toUpperCase() + message.slice(1);
}

export async function updateProfile(
  db: Db,
  cardId: string,
  input: unknown,
): Promise<StoredProfile> {
  const body = (input ?? {}) as Record<string, unknown>;
  let profile: Profile;
  try {
    profile = validateProfile({ ...(body.profile as object), id: cardId });
  } catch (error) {
    throw new UserError(friendlyValidation(error));
  }
  const customHtml = typeof body.customHtml === "string" ? body.customHtml : "";
  if (customHtml.length > CUSTOM_HTML_MAX)
    throw new UserError(
      `Custom HTML must be under ${CUSTOM_HTML_MAX.toLocaleString("en")} characters.`,
    );
  const useCustomHtml = body.useCustomHtml === true;
  if (useCustomHtml && !customHtml.trim())
    throw new UserError("Add some HTML before switching to your own page.");
  try {
    const [row] = await db.query<ProfileRow>(
      `UPDATE profiles SET slug = $2, data = $3::jsonb, custom_html = $4,
         use_custom_html = $5, updated_at = now()
       WHERE card_id = $1
       RETURNING card_id, slug, data, custom_html, use_custom_html`,
      [
        cardId,
        profile.slug,
        JSON.stringify(profile),
        customHtml,
        useCustomHtml,
      ],
    );
    if (!row) throw new UserError("Profile not found.", 404);
    return toStored(row);
  } catch (error) {
    if (isUniqueViolation(error))
      throw new UserError(
        "That profile address is already taken. Try another.",
        409,
      );
    throw error;
  }
}

// ---------- Sign-in ----------

const TOO_MANY = "Too many attempts. Wait 15 minutes, then try again.";

/**
 * Counts an attempt before the password is checked, so parallel guesses cannot
 * exceed the limit. Each limit is per key; callers pair a per-network key (low
 * limit) with a per-account key (higher limit) so one visitor cannot lock an
 * owner out, while spreading guesses across many addresses is still capped.
 */
async function countAttempt(
  db: Db,
  limits: { key: string; max: number }[],
): Promise<void> {
  for (const { key, max } of limits) {
    const [row] = await db.query<{ failures: number; locked: boolean }>(
      `INSERT INTO login_failures AS f (account, failures, first_failure_at)
       VALUES ($1, 1, now())
       ON CONFLICT (account) DO UPDATE SET
         failures = CASE WHEN f.first_failure_at < now() - interval '${FAILURE_WINDOW}'
           THEN 1 ELSE f.failures + 1 END,
         first_failure_at = CASE WHEN f.first_failure_at < now() - interval '${FAILURE_WINDOW}'
           THEN now() ELSE f.first_failure_at END
       RETURNING failures, coalesce(locked_until > now(), false) AS locked`,
      [key],
    );
    if (row.locked) throw new UserError(TOO_MANY, 429);
    if (row.failures > max) {
      await db.query(
        `UPDATE login_failures SET locked_until = now() + interval '${FAILURE_WINDOW}'
         WHERE account = $1`,
        [key],
      );
      throw new UserError(TOO_MANY, 429);
    }
  }
}

async function clearAttempts(db: Db, keys: string[]): Promise<void> {
  await db.query("DELETE FROM login_failures WHERE account = ANY($1::text[])", [
    keys,
  ]);
}

function attemptLimits(account: string, client: string) {
  return [
    { key: `${account}|${client}`, max: MAX_FAILURES },
    { key: account, max: MAX_ACCOUNT_FAILURES },
  ];
}

const WRONG_LOGIN = "That profile address or password isn't right.";

export async function loginOwner(
  db: Db,
  identifier: string,
  password: string,
  client = "unknown",
): Promise<{ token: string; cardId: string }> {
  const handle = identifier
    .trim()
    .toLowerCase()
    .replace(/^.*\/profile\//, "");
  const [row] = await db.query<{ card_id: string; password_hash: string }>(
    isCardId(handle)
      ? "SELECT card_id, password_hash FROM profiles WHERE card_id = $1"
      : "SELECT card_id, password_hash FROM profiles WHERE slug = $1",
    [handle],
  );
  if (!row) throw new UserError(WRONG_LOGIN, 401);
  const limits = attemptLimits(`owner:${row.card_id}`, client);
  await countAttempt(db, limits);
  if (!(await verifyPassword(password, row.password_hash)))
    throw new UserError(WRONG_LOGIN, 401);
  await clearAttempts(
    db,
    limits.map((limit) => limit.key),
  );
  return {
    token: await createSession(db, "owner", row.card_id),
    cardId: row.card_id,
  };
}

export async function loginAdmin(
  db: Db,
  password: string,
  adminPassword: string | undefined,
  client = "unknown",
  role: "admin" | "device" = "admin",
): Promise<string> {
  if (!adminPassword || adminPassword.length < 16)
    throw new UserError(
      "Admin sign-in is turned off. Set ADMIN_PASSWORD (16+ characters) on the deployment.",
      503,
    );
  // The app and the admin page share one password, so they share its limits.
  const limits = attemptLimits("admin", client);
  await countAttempt(db, limits);
  if (!secretsMatch(password, adminPassword))
    throw new UserError("That password isn't right.", 401);
  await clearAttempts(
    db,
    limits.map((limit) => limit.key),
  );
  return createSession(db, role, null);
}

export async function changePassword(
  db: Db,
  cardId: string,
  currentSessionToken: string,
  current: string,
  next: string,
): Promise<void> {
  const newPassword = checkPassword(next);
  const limits = [{ key: `password:${cardId}`, max: MAX_FAILURES }];
  await countAttempt(db, limits);
  const [row] = await db.query<{ password_hash: string }>(
    "SELECT password_hash FROM profiles WHERE card_id = $1",
    [cardId],
  );
  if (!row || !(await verifyPassword(current, row.password_hash)))
    throw new UserError("Your current password isn't right.", 401);
  await clearAttempts(
    db,
    limits.map((limit) => limit.key),
  );
  const hash = await hashPassword(newPassword);
  await db.query(
    "UPDATE profiles SET password_hash = $2, updated_at = now() WHERE card_id = $1",
    [cardId, hash],
  );
  // Any outstanding reset link and other signed-in devices stop working.
  await db.query(
    "UPDATE cards SET reset_hash = NULL, reset_expires_at = NULL WHERE id = $1",
    [cardId],
  );
  await db.query(
    "DELETE FROM sessions WHERE card_id = $1 AND token_hash <> $2",
    [cardId, sha256(currentSessionToken)],
  );
}

// ---------- Sessions ----------

export async function createSession(
  db: Db,
  role: "owner" | "admin" | "device",
  cardId: string | null,
): Promise<string> {
  const token = newToken(32);
  const lifetime =
    role === "owner"
      ? `${OWNER_SESSION_DAYS} days`
      : role === "device"
        ? `${DEVICE_SESSION_HOURS} hours`
        : `${ADMIN_SESSION_HOURS} hours`;
  await db.query("DELETE FROM sessions WHERE expires_at < now()");
  await db.query(
    `INSERT INTO sessions (token_hash, role, card_id, expires_at)
     VALUES ($1, $2, $3, now() + interval '${lifetime}')`,
    [sha256(token), role, cardId],
  );
  return token;
}

export async function readSession(
  db: Db,
  token: string | undefined,
  role: "owner" | "admin" | "device",
): Promise<{ cardId: string | null } | undefined> {
  if (!token) return undefined;
  const [row] = await db.query<{ card_id: string | null }>(
    "SELECT card_id FROM sessions WHERE token_hash = $1 AND role = $2 AND expires_at > now()",
    [sha256(token), role],
  );
  return row && { cardId: row.card_id };
}

export async function endSession(
  db: Db,
  token: string | undefined,
): Promise<void> {
  if (token)
    await db.query("DELETE FROM sessions WHERE token_hash = $1", [
      sha256(token),
    ]);
}
