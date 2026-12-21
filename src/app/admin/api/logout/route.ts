import { cookies } from "next/headers";
import { endSession } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { ADMIN_COOKIE } from "@/lib/security";
import { clearSessionCookie, handleMutation, json } from "@/lib/server";

export async function POST(request: Request) {
  return handleMutation(request, async () => {
    await endSession(await getDb(), (await cookies()).get(ADMIN_COOKIE)?.value);
    await clearSessionCookie("admin");
    return json({ ok: true });
  });
}
