import { cookies } from "next/headers";
import { endSession } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { OWNER_COOKIE } from "@/lib/security";
import { clearSessionCookie, handleMutation, json } from "@/lib/server";

export async function POST(request: Request) {
  return handleMutation(request, async () => {
    await endSession(await getDb(), (await cookies()).get(OWNER_COOKIE)?.value);
    await clearSessionCookie("owner");
    return json({ ok: true });
  });
}
