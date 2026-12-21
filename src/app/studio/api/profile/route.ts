import { UserError, updateProfile } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { handleMutation, json, ownerSession } from "@/lib/server";

export async function PUT(request: Request) {
  return handleMutation(request, async (body) => {
    const session = await ownerSession();
    if (!session)
      throw new UserError("Sign in again to save your profile.", 401);
    const saved = await updateProfile(await getDb(), session.cardId, body);
    return json(saved);
  });
}
