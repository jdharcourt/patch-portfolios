import { createSession, resetPassword } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { handleMutation, json, setSessionCookie, text } from "@/lib/server";

export async function POST(request: Request) {
  return handleMutation(request, async (body) => {
    const db = await getDb();
    const cardId = await resetPassword(db, {
      cardId: text(body.cardId),
      key: text(body.key),
      password: text(body.password),
    });
    await setSessionCookie("owner", await createSession(db, "owner", cardId));
    return json({ ok: true });
  });
}
