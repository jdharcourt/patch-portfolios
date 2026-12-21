import { confirmCardWritten } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { handleDeviceRequest, json, text } from "@/lib/server";

export async function POST(request: Request) {
  return handleDeviceRequest(request, async (body) => {
    await confirmCardWritten(await getDb(), {
      id: text(body.id),
      key: text(body.key),
    });
    return json({ ok: true });
  });
}
