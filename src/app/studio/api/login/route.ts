import { loginOwner } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import {
  clientAddress,
  handleMutation,
  json,
  setSessionCookie,
  text,
} from "@/lib/server";

export async function POST(request: Request) {
  return handleMutation(request, async (body) => {
    const { token } = await loginOwner(
      await getDb(),
      text(body.identifier),
      text(body.password),
      clientAddress(request),
    );
    await setSessionCookie("owner", token);
    return json({ ok: true });
  });
}
