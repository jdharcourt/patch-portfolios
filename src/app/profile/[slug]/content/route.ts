import { findProfileBySlug } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import {
  CUSTOM_PAGE_SANDBOX,
  publicOrigin,
  userContentOrigin,
} from "@/lib/security";

/**
 * Raw owner-written HTML. The CSP sandbox header gives this document an opaque
 * origin, so its scripts can never act as Patch. As a second layer, browsers
 * that are not loading it into the profile's frame are sent to the profile page.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const stored = await findProfileBySlug(await getDb(), slug);
  if (!stored?.useCustomHtml)
    return new Response("Not found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  const destination = request.headers.get("sec-fetch-dest");
  if (destination && destination !== "iframe") {
    const profile = `/profile/${stored.profile.slug}`;
    return new Response(null, {
      status: 307,
      headers: {
        Location: userContentOrigin() ? `${publicOrigin()}${profile}` : profile,
        "Cache-Control": "no-store",
      },
    });
  }
  return new Response(stored.customHtml, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `sandbox ${CUSTOM_PAGE_SANDBOX}; frame-ancestors 'self' ${publicOrigin()}`,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
    },
  });
}
