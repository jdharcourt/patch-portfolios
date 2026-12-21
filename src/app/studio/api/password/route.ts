import { changePassword, UserError } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { handleMutation, json, ownerSession, text } from "@/lib/server";

export async function POST(request: Request) {
  return handleMutation(request, async (body) => {
    const session = await ownerSession();
    if (!session)
      throw new UserError("Sign in again to change your password.", 401);
    await changePassword(
      await getDb(),
      session.cardId,
      session.token,
      text(body.current),
      text(body.next),
    );
    return json({ ok: true });
  });
}
