import { z } from "zod";
import { getUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, sameOrigin } from "@/lib/http";
import { uploadUrl } from "@/lib/storage";
import { rateKey, rateLimit } from "@/lib/rate-limit";

const schema = z.object({ fileName: z.string().min(1).max(255), mimeType: z.enum(["video/mp4", "video/quicktime", "video/webm"]), size: z.number().int().positive().max(500 * 1024 * 1024), durationSeconds: z.number().positive().max(60 * 60) });

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  try {
    const user = await getUser(request);
    if (!user) return Response.json({ error: "AUTHENTICATION_REQUIRED" }, { status: 401 });
    if (process.env.TIKTOK_CLIENT_DOMAIN_VERIFIED !== "true") return Response.json({ error: "TIKTOK_DOMAIN_NOT_VERIFIED" }, { status: 503 });
    const limit = await rateLimit(rateKey(request, `upload:${user.id}`), 10, 60 * 10);
    if (!limit.allowed) return Response.json({ error: "RATE_LIMITED" }, { status: 429, headers: { "retry-after": String(limit.retryAfter) } });
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "INVALID_VIDEO", details: parsed.error.flatten().fieldErrors }, { status: 400 });
    const { fileName, mimeType, size, durationSeconds } = parsed.data;
    const cleanName = fileName.replace(/[\x00-\x1f\x7f/\\]/g, "_").slice(0, 255);
    const id = crypto.randomUUID();
    const extension = cleanName.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10) || "video";
    const key = `users/${user.id}/uploads/${id}.${extension}`;
    const db = getDb();
    const saved = await db.begin(async tx => {
      await tx`SELECT id FROM app_user WHERE id = ${user.id} FOR UPDATE`;
      const [count] = await tx<{ count: number }[]>`SELECT count(*)::int AS count FROM scheduled_post WHERE user_id = ${user.id} AND status IN ('scheduled', 'publishing', 'processing')`;
      if (count.count >= 6) return false;
      await tx`INSERT INTO media_upload (id, user_id, object_key, original_file_name, mime_type, file_size_bytes, duration_seconds, status, expires_at) VALUES (${id}, ${user.id}, ${key}, ${cleanName}, ${mimeType}, ${size}, ${durationSeconds}, 'uploading', now() + interval '2 hours')`;
      return true;
    });
    if (!saved) return Response.json({ error: "POST_LIMIT_REACHED" }, { status: 409 });
    const url = await uploadUrl(key, mimeType);
    return Response.json({ uploadId: id, url, method: "PUT", headers: { "content-type": mimeType }, expiresIn: 900 }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
