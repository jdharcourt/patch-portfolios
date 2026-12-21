import { getProfileByCardId } from "@/lib/profiles";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const p = getProfileByCardId((await params).id);
  if (!p)
    return new Response("This card is not assigned to a profile.", {
      status: 404,
    });
  return new Response(null, {
    status: 307,
    headers: { Location: `/profile/${p.slug}`, "Cache-Control": "no-store" },
  });
}
