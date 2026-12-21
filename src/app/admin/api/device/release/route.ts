import { releaseCards } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { handleDeviceRequest, json, text } from "@/lib/server";

export async function POST(request: Request) {
  return handleDeviceRequest(request, async (body) => {
    const cards = Array.isArray(body.cards) ? body.cards.slice(0, 50) : [];
    await releaseCards(
      await getDb(),
      cards.map((card: { id?: unknown; key?: unknown }) => ({
        id: text(card?.id),
        key: text(card?.key),
      })),
    );
    return json({ ok: true });
  });
}
