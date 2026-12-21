import {
  createHash,
  randomBytes,
  scrypt,
  timingSafeEqual,
  type ScryptOptions,
} from "node:crypto";
import { PASSWORD_MAX, PASSWORD_MIN } from "./password-rules";

const SCRYPT: ScryptOptions = {
  N: 2 ** 15,
  r: 8,
  p: 1,
  maxmem: 64 * 1024 * 1024,
};
const KEY_LENGTH = 64;

function derive(
  password: string,
  salt: Buffer,
  options: ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(
      password.normalize("NFKC"),
      salt,
      KEY_LENGTH,
      options,
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
}

export { PASSWORD_MAX, PASSWORD_MIN };

export function validatePassword(input: unknown): string {
  if (typeof input !== "string") throw new Error("Enter a password.");
  if (input.length < PASSWORD_MIN)
    throw new Error(
      `Use at least ${PASSWORD_MIN} characters for your password.`,
    );
  if (input.length > PASSWORD_MAX)
    throw new Error(
      `Use at most ${PASSWORD_MAX} characters for your password.`,
    );
  return input;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, SCRYPT);
  return [
    "scrypt",
    SCRYPT.N,
    SCRYPT.r,
    SCRYPT.p,
    salt.toString("base64url"),
    key.toString("base64url"),
  ].join("$");
}

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const [scheme, n, r, p, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64url");
  const actual = await derive(password, Buffer.from(salt, "base64url"), {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: SCRYPT.maxmem,
  });
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Constant-time comparison for secrets of any length. */
export function secretsMatch(a: string, b: string): boolean {
  return timingSafeEqual(
    createHash("sha256").update(a).digest(),
    createHash("sha256").update(b).digest(),
  );
}

export function newToken(bytes = 24): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("base64url");
}

const production = process.env.NODE_ENV === "production";

/**
 * Session cookies use the __Host- prefix in production: the browser then only
 * accepts them when Secure, Path=/ and without a Domain attribute, pinning each
 * one to the exact host that set it. Subdomains can neither read nor overwrite
 * them. http://localhost development cannot use the prefix.
 */
export const OWNER_COOKIE = production ? "__Host-patch_owner" : "patch_owner";
export const ADMIN_COOKIE = production ? "__Host-patch_admin" : "patch_admin";

export function sessionCookie(
  name: string,
  value: string,
  maxAgeSeconds: number,
  sameSite: "lax" | "strict",
) {
  return {
    name,
    value,
    httpOnly: true,
    secure: production,
    sameSite,
    path: "/",
    maxAge: maxAgeSeconds,
  } as const;
}

/** The canonical public origin used for card and profile URLs. */
export function publicOrigin(): string {
  const value = process.env.PUBLIC_ORIGIN ?? "https://www.joinpatch.org";
  const parsed = new URL(value);
  if (parsed.protocol !== "https:" && parsed.hostname !== "localhost")
    throw new Error("PUBLIC_ORIGIN must be an https origin.");
  return parsed.origin;
}

/**
 * Optional separate origin for owner-written pages (for example a dedicated
 * domain added to this Vercel project). Patch's __Host- cookies never reach it.
 */
export function userContentOrigin(): string {
  const value = process.env.USER_CONTENT_ORIGIN;
  if (!value) return "";
  const parsed = new URL(value);
  if (parsed.protocol !== "https:")
    throw new Error("USER_CONTENT_ORIGIN must be an https origin.");
  return parsed.origin;
}

/**
 * Rejects state-changing requests that did not come from one of our own pages,
 * including requests from sandboxed custom profile code (opaque "null" origin).
 */
export function isSameOriginRequest(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null) return site === "same-origin";
  const origin = request.headers.get("origin");
  if (!origin) return false;
  return origin === new URL(request.url).origin || origin === publicOrigin();
}

/** Sandbox for owner-written HTML and JS. Never add allow-same-origin. */
export const CUSTOM_PAGE_SANDBOX = [
  "allow-scripts",
  "allow-forms",
  "allow-modals",
  "allow-popups",
  "allow-popups-to-escape-sandbox",
  "allow-downloads",
  "allow-top-navigation-by-user-activation",
].join(" ");
