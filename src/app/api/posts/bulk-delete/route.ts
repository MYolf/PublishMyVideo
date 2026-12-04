import { z } from "zod";
import { getUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, sameOrigin } from "@/lib/http";
import { rateKey, rateLimit } from "@/lib/rate-limit";

const schema = z.object({ ids: z.array(z.uuid()).min(1).max(100) });

// Removes published posts from the user's in-app history only. TikTok posts stay online:
// the scheduled_post rows are local records, and their publication history cascades.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  try {
    const user = await getUser(request);
    if (!user) return Response.json({ error: "AUTHENTICATION_REQUIRED" }, { status: 401 });
    const limit = await rateLimit(rateKey(request, `bulk-delete:${user.id}`), 10, 60);
    if (!limit.allowed) return Response.json({ error: "RATE_LIMITED" }, { status: 429, headers: { "retry-after": String(limit.retryAfter) } });
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "INVALID_REQUEST" }, { status: 400 });
    const rows = await getDb()<{ id: string }[]>`
      DELETE FROM scheduled_post WHERE user_id = ${user.id} AND status = 'published' AND id = ANY(${parsed.data.ids}) RETURNING id`;
    return Response.json({ deleted: rows.length }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
