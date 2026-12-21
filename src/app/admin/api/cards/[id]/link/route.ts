import { cardUrl, issueCardLink, UserError } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { publicOrigin } from "@/lib/security";
import { adminSession, handleMutation, json } from "@/lib/server";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return handleMutation(request, async () => {
    if (!(await adminSession())) throw new UserError("Sign in again.", 401);
    const link = await issueCardLink(await getDb(), id);
    return json({
      id: link.id,
      kind: link.kind,
      url: cardUrl(publicOrigin(), link.id, link.key),
    });
  });
}
