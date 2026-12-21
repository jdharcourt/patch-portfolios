import { cookies } from "next/headers";
import { readSession, UserError } from "./accounts";
import { getDb } from "./db";
import {
  ADMIN_COOKIE,
  isSameOriginRequest,
  OWNER_COOKIE,
  sessionCookie,
} from "./security";

export function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/**
 * Wraps every state-changing endpoint: same-origin and JSON-only (so plain
 * cross-site forms and sandboxed profile code are refused), with user-safe errors.
 */
export async function handleMutation(
  request: Request,
  run: (body: Record<string, unknown>) => Promise<Response>,
): Promise<Response> {
  if (!isSameOriginRequest(request))
    return json({ error: "This request must come from the Patch site." }, 403);
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return json({ error: "Unsupported request." }, 415);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return json({ error: "Invalid request." }, 400);
  try {
    return await run(body as Record<string, unknown>);
  } catch (error) {
    if (error instanceof UserError)
      return json({ error: error.message }, error.status);
    console.error(error);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
}

export function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * For the iOS card programmer. Authenticates with an `Authorization: Bearer`
 * device token and never reads cookies, so browsers can't be tricked into
 * calling it (they can't attach that header cross-site without CORS, which
 * these routes don't grant). Device tokens can only lease and confirm cards.
 */
export async function handleDeviceRequest(
  request: Request,
  run: (body: Record<string, unknown>, token: string) => Promise<Response>,
  { requireToken = true } = {},
): Promise<Response> {
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return json({ error: "Unsupported request." }, 415);
  const token =
    /^Bearer ([A-Za-z0-9_-]{20,})$/.exec(
      request.headers.get("authorization") ?? "",
    )?.[1] ?? "";
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return json({ error: "Invalid request." }, 400);
  try {
    if (requireToken && !(await readSession(await getDb(), token, "device")))
      return json({ error: "Sign in again." }, 401);
    return await run(body as Record<string, unknown>, token);
  } catch (error) {
    if (error instanceof UserError)
      return json({ error: error.message }, error.status);
    console.error(error);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
}

/** The visitor's address as reported by Vercel, used only for sign-in limits. */
export function clientAddress(request: Request): string {
  return (
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    "unknown"
  ).slice(0, 64);
}

export async function ownerSession(): Promise<
  { cardId: string; token: string } | undefined
> {
  const token = (await cookies()).get(OWNER_COOKIE)?.value;
  const session = await readSession(await getDb(), token, "owner");
  return session?.cardId && token
    ? { cardId: session.cardId, token }
    : undefined;
}

export async function adminSession(): Promise<{ token: string } | undefined> {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  const session = await readSession(await getDb(), token, "admin");
  return session && token ? { token } : undefined;
}

export async function setSessionCookie(
  role: "owner" | "admin",
  token: string,
): Promise<void> {
  const jar = await cookies();
  if (role === "owner")
    jar.set(sessionCookie(OWNER_COOKIE, token, 60 * 60 * 24 * 30, "lax"));
  else jar.set(sessionCookie(ADMIN_COOKIE, token, 60 * 60 * 12, "strict"));
}

export async function clearSessionCookie(
  role: "owner" | "admin",
): Promise<void> {
  // Expire with the same attributes; browsers ignore __Host- deletions without Secure.
  const jar = await cookies();
  if (role === "owner") jar.set(sessionCookie(OWNER_COOKIE, "", 0, "lax"));
  else jar.set(sessionCookie(ADMIN_COOKIE, "", 0, "strict"));
}
