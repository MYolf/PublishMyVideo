import { getUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, sameOrigin } from "@/lib/http";
import { headObject } from "@/lib/storage";
import { ensureTikTokCompatibleVideo } from "@/lib/video-inspect";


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
    try {
      await ensureTikTokCompatibleVideo(upload.object_key, upload.mime_type, Number(remote.ContentLength));
    } catch (error) {
      // Reject before scheduling: TikTok documents H.264/H.265/VP8/VP9 only, and its
      // thumbnail pipeline breaks on other codecs (e.g. AV1). Flag the file for cleanup.
      if (error instanceof Error && (error.message.startsWith("UNSUPPORTED_VIDEO_CODEC:") || error.message === "VIDEO_CODEC_UNREADABLE")) {
        await db`UPDATE media_upload SET status = 'deleted' WHERE id = ${id} AND user_id = ${user.id} AND status = 'uploading'`;
        const codec = error.message.startsWith("UNSUPPORTED_VIDEO_CODEC:") ? error.message.split(":")[1] : null;
        return Response.json(codec ? { error: "UNSUPPORTED_VIDEO_CODEC", codec } : { error: "VIDEO_CODEC_UNREADABLE" }, { status: 422 });
      }
      throw error;
    }
    await db`UPDATE media_upload SET status = 'ready' WHERE id = ${id} AND user_id = ${user.id} AND status = 'uploading'`;
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
