import { DEVICE_SESSION_HOURS, loginAdmin } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { publicOrigin } from "@/lib/security";
import { clientAddress, handleDeviceRequest, json, text } from "@/lib/server";

export async function POST(request: Request) {
  return handleDeviceRequest(
    request,
    async (body) => {
      const token = await loginAdmin(
        await getDb(),
        text(body.password),
        process.env.ADMIN_PASSWORD,
        clientAddress(request),
        "device",
      );
      return json({
        token,
        expiresInSeconds: DEVICE_SESSION_HOURS * 60 * 60,
        linkOrigin: publicOrigin(),
      });
    },
    { requireToken: false },
  );
}
