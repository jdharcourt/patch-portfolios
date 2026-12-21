import { cardUrl, leaseCardsForWriting } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { publicOrigin } from "@/lib/security";
import { handleDeviceRequest, json } from "@/lib/server";

export async function POST(request: Request) {
  return handleDeviceRequest(request, async (body) => {
    const cards = await leaseCardsForWriting(await getDb(), Number(body.count));
    const origin = publicOrigin();
    return json({
      cards: cards.map((card) => ({
        id: card.id,
        key: card.key,
        url: cardUrl(origin, card.id, card.key),
      })),
    });
  });
}
