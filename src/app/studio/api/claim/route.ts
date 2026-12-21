import { claimCard, createSession } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { handleMutation, json, setSessionCookie, text } from "@/lib/server";

export async function POST(request: Request) {
  return handleMutation(request, async (body) => {
    const db = await getDb();
    const cardId = await claimCard(db, {
      cardId: text(body.cardId),
      key: text(body.key),
      name: text(body.name),
      slug: text(body.slug),
      password: text(body.password),
    });
    await setSessionCookie("owner", await createSession(db, "owner", cardId));
    return json({ ok: true });
  });
}
