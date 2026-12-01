import { z } from "zod";
import { getUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, sameOrigin } from "@/lib/http";
import { deleteObject } from "@/lib/storage";

const schema = z.object({ title: z.string().trim().min(1).max(100), caption: z.string().max(2200), scheduledAt: z.iso.datetime(), timezone: z.string().min(1).max(100), consent: z.literal(true) });

export async function PATCH(request: Request, context: RouteContext<"/api/posts/[id]">) {
  if (!sameOrigin(request)) return Response.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  try {
    const user = await getUser(request);
    if (!user) return Response.json({ error: "AUTHENTICATION_REQUIRED" }, { status: 401 });
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "INVALID_POST", details: parsed.error.flatten().fieldErrors }, { status: 400 });
    const { id } = await context.params;
    const data = parsed.data;
    const at = new Date(data.scheduledAt);
    if (at.getTime() < Date.now() + 60_000) return Response.json({ error: "SCHEDULE_MUST_BE_IN_FUTURE" }, { status: 400 });
    try { new Intl.DateTimeFormat("en", { timeZone: data.timezone }); } catch { return Response.json({ error: "INVALID_TIMEZONE" }, { status: 400 }); }
    const rows = await getDb()<{ id: string }[]>`
      UPDATE scheduled_post SET title = ${data.title}, caption = ${data.caption}, scheduled_at = ${at.toISOString()}, timezone = ${data.timezone}, consented_at = now(), updated_at = now()
      WHERE id = ${id} AND user_id = ${user.id} AND status = 'scheduled' RETURNING id`;
    if (!rows.length) return Response.json({ error: "POST_NOT_EDITABLE" }, { status: 404 });
    await getDb()`INSERT INTO publication_history (post_id, event, detail) VALUES (${id}, 'edited', ${getDb().json({ consentVersion: "v1" })})`;
    return Response.json({ ok: true });
  } catch (error) { return jsonError(error); }
}

export async function DELETE(request: Request, context: RouteContext<"/api/posts/[id]">) {
  if (!sameOrigin(request)) return Response.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  try {
    const user = await getUser(request);
    if (!user) return Response.json({ error: "AUTHENTICATION_REQUIRED" }, { status: 401 });
    const { id } = await context.params;
    const db = getDb();
    const [post] = await db.begin(async tx => {
      const [row] = await tx<{ id: string; media_upload_id: string; file_key: string | null }[]>`
        UPDATE scheduled_post SET status = 'cancelled', updated_at = now()
        WHERE id = ${id} AND user_id = ${user.id} AND status = 'scheduled' RETURNING id, media_upload_id, file_key`;
      if (row) {
        await tx`UPDATE media_upload SET status = 'deleted' WHERE id = ${row.media_upload_id}`;
        await tx`INSERT INTO publication_history (post_id, event) VALUES (${row.id}, 'cancelled')`;
      }
      return row ? [row] : [];
    });
    if (!post) return Response.json({ error: "POST_NOT_CANCELLABLE" }, { status: 404 });
    if (post.file_key) {
      try {
        await deleteObject(post.file_key);
        await db`UPDATE scheduled_post SET file_key = null WHERE id = ${id} AND user_id = ${user.id}`;
      } catch (error) { console.error("Cancelled media cleanup deferred", { postId: id, error: error instanceof Error ? error.message : "unknown" }); }
    }
    return Response.json({ ok: true });
  } catch (error) { return jsonError(error); }
}
