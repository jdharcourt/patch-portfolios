import { endSession } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { handleDeviceRequest, json } from "@/lib/server";

export async function POST(request: Request) {
  return handleDeviceRequest(request, async (_body, token) => {
    await endSession(await getDb(), token);
    return json({ ok: true });
  });
}
