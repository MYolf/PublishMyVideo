import { getUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, sameOrigin, sessionCookie } from "@/lib/http";
import { deleteObject } from "@/lib/storage";


export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  try {
    const user = await getUser(request);
    if (!user) return Response.json({ error: "AUTHENTICATION_REQUIRED" }, { status: 401 });
    const db = getDb();
    const keys = await db.begin(async tx => {
      await tx`SELECT id FROM app_user WHERE id = ${user.id} FOR UPDATE`;
      const [inProgress] = await tx<{ count: number }[]>`SELECT count(*)::int AS count FROM scheduled_post WHERE user_id = ${user.id} AND status IN ('publishing', 'processing')`;
      if (inProgress.count) throw new Error("POST_IN_PROGRESS");
      const scheduled = await tx<{ id: string }[]>`UPDATE scheduled_post SET status = 'cancelled', retry_allowed = false, updated_at = now() WHERE user_id = ${user.id} AND status = 'scheduled' RETURNING id`;
      for (const post of scheduled) await tx`INSERT INTO publication_history (post_id, event) VALUES (${post.id}, 'account_deletion_requested')`;
      await tx`UPDATE tiktok_account SET revoked_at = now(), access_token_ciphertext = '', refresh_token_ciphertext = '', scopes = '{}' WHERE user_id = ${user.id} AND revoked_at IS NULL`;
      await tx`UPDATE media_upload SET status = 'deleted' WHERE user_id = ${user.id}`;
      await tx`DELETE FROM app_session WHERE user_id = ${user.id}`;
      await tx`UPDATE app_user SET deleted_at = now(), updated_at = now() WHERE id = ${user.id}`;
      const rows = await tx<{ object_key: string }[]>`SELECT object_key FROM media_upload WHERE user_id = ${user.id} UNION SELECT file_key AS object_key FROM scheduled_post WHERE user_id = ${user.id} AND file_key IS NOT NULL`;
      return [...new Set(rows.map(row => row.object_key))];
    });
    let cleanupPending = false;
    for (const key of keys) {
      try { await deleteObject(key); }
      catch { cleanupPending = true; }
    }
    if (!cleanupPending) await db`DELETE FROM app_user WHERE id = ${user.id} AND deleted_at IS NOT NULL`;
    return Response.json({ ok: true, cleanupPending }, { status: cleanupPending ? 202 : 200, headers: { "set-cookie": sessionCookie("", 0), "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "POST_IN_PROGRESS") return Response.json({ error: "POST_IN_PROGRESS" }, { status: 409 });
    return jsonError(error);
  }
}
