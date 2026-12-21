import { checkDatabase } from "@/lib/db-health";

/**
 * Read-only status for checking a deployment's Supabase setup. Reports only
 * coarse, non-secret facts: which variable is used, regions, RLS and latency.
 */
export async function GET() {
  const health = await checkDatabase();
  return Response.json(health, {
    status: health.ok ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
