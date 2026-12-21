import { loginAdmin } from "@/lib/accounts";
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
    const token = await loginAdmin(
      await getDb(),
      text(body.password),
      process.env.ADMIN_PASSWORD,
      clientAddress(request),
    );
    await setSessionCookie("admin", token);
    return json({ ok: true });
  });
}
