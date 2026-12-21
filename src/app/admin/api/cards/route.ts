import {
  buildCardCsv,
  cardUrl,
  generateCards,
  UserError,
} from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { publicOrigin } from "@/lib/security";
import { adminSession, handleMutation, json } from "@/lib/server";

export async function POST(request: Request) {
  return handleMutation(request, async (body) => {
    if (!(await adminSession())) throw new UserError("Sign in again.", 401);
    const cards = await generateCards(await getDb(), Number(body.count));
    const origin = publicOrigin();
    return json({
      cards: cards.map((card) => ({
        id: card.id,
        url: cardUrl(origin, card.id, card.key),
      })),
      csv: buildCardCsv(origin, cards),
    });
  });
}
