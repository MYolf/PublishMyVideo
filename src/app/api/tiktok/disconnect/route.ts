import { getUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, sameOrigin } from "@/lib/http";
import { deleteObject } from "@/lib/storage";


export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  try {
    const user = await getUser(request);
    if (!user) return Response.json({ error: "AUTHENTICATION_REQUIRED" }, { status: 401 });
    const db = getDb();
    const result = await db.begin(async tx => {
      await tx`SELECT id FROM app_user WHERE id = ${user.id} FOR UPDATE`;
      const [inProgress] = await tx<{ count: number }[]>`SELECT count(*)::int AS count FROM scheduled_post WHERE user_id = ${user.id} AND status IN ('publishing', 'processing')`;
      if (inProgress.count) return { busy: true, keys: [] as string[] };
      const posts = await tx<{ id: string; media_upload_id: string; file_key: string | null }[]>`
        UPDATE scheduled_post SET status = 'cancelled', retry_allowed = false, updated_at = now()
        WHERE user_id = ${user.id} AND status = 'scheduled' RETURNING id, media_upload_id, file_key`;
      for (const post of posts) {
        await tx`UPDATE media_upload SET status = 'deleted' WHERE id = ${post.media_upload_id}`;
        await tx`INSERT INTO publication_history (post_id, event) VALUES (${post.id}, 'tiktok_disconnected')`;
      }
      await tx`UPDATE tiktok_account SET revoked_at = now(), access_token_ciphertext = '', refresh_token_ciphertext = '', scopes = '{}' WHERE user_id = ${user.id} AND revoked_at IS NULL`;
      return { busy: false, keys: posts.map(post => post.file_key).filter((key): key is string => Boolean(key)) };
    });
    if (result.busy) return Response.json({ error: "POST_IN_PROGRESS" }, { status: 409 });
    let cleanupPending = false;
    for (const key of result.keys) {
      try { await deleteObject(key); }
      catch { cleanupPending = true; }
    }
    if (!cleanupPending) await db`UPDATE scheduled_post SET file_key = null WHERE user_id = ${user.id} AND status = 'cancelled'`;
    return Response.json({ ok: true, cleanupPending });
  } catch (error) { return jsonError(error); }
}
