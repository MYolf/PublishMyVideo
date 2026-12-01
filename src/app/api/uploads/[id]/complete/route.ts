import { getUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, sameOrigin } from "@/lib/http";
import { headObject } from "@/lib/storage";


export async function POST(request: Request, context: RouteContext<"/api/uploads/[id]/complete">) {
  if (!sameOrigin(request)) return Response.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  try {
    const user = await getUser(request);
    if (!user) return Response.json({ error: "AUTHENTICATION_REQUIRED" }, { status: 401 });
    const { id } = await context.params;
    const db = getDb();
    const [upload] = await db<{ id: string; object_key: string; file_size_bytes: string | number; mime_type: string }[]>`
      SELECT id, object_key, file_size_bytes, mime_type FROM media_upload WHERE id = ${id} AND user_id = ${user.id} AND status = 'uploading' AND expires_at > now() LIMIT 1`;
    if (!upload) return Response.json({ error: "UPLOAD_NOT_FOUND" }, { status: 404 });
    const remote = await headObject(upload.object_key);
    if (Number(remote.ContentLength) !== Number(upload.file_size_bytes) || remote.ContentType !== upload.mime_type) {
      return Response.json({ error: "UPLOADED_FILE_MISMATCH" }, { status: 422 });
    }
    await db`UPDATE media_upload SET status = 'ready' WHERE id = ${id} AND user_id = ${user.id} AND status = 'uploading'`;
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
