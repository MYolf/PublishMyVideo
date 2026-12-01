import { getUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, sameOrigin } from "@/lib/http";
import { freshTikTokToken } from "@/lib/tiktok";


export async function POST(request: Request, context: RouteContext<"/api/posts/[id]/retry">) {
  if (!sameOrigin(request)) return Response.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  try {
    const user = await getUser(request);
    if (!user) return Response.json({ error: "AUTHENTICATION_REQUIRED" }, { status: 401 });
    const { id } = await context.params;
    const { scopes } = await freshTikTokToken(user.id);
    if (!scopes.includes("video.publish")) return Response.json({ error: "PUBLISH_SCOPE_REQUIRED" }, { status: 403 });
    const db = getDb();
    const result = await db.begin(async tx => {
      await tx`SELECT id FROM app_user WHERE id = ${user.id} FOR UPDATE`;
      const [count] = await tx<{ count: number }[]>`SELECT count(*)::int AS count FROM scheduled_post WHERE user_id = ${user.id} AND status IN ('scheduled', 'publishing', 'processing')`;
      if (count.count >= 6) return "limit" as const;
      const [post] = await tx<{ id: string }[]>`
        UPDATE scheduled_post SET status = 'scheduled', scheduled_at = now() + interval '1 minute', publish_id = null,
          last_error = null, retry_allowed = false, failure_expires_at = null, updated_at = now()
        WHERE id = ${id} AND user_id = ${user.id} AND status = 'failed' AND retry_allowed = true AND file_key IS NOT NULL AND failure_expires_at > now()
        RETURNING id`;
      if (!post) return "unavailable" as const;
      await tx`INSERT INTO publication_history (post_id, event) VALUES (${post.id}, 'retry_scheduled')`;
      return "ok" as const;
    });
    if (result === "limit") return Response.json({ error: "POST_LIMIT_REACHED" }, { status: 409 });
    if (result === "unavailable") return Response.json({ error: "RETRY_UNAVAILABLE" }, { status: 409 });
    return Response.json({ ok: true });
  } catch (error) { return jsonError(error); }
}
