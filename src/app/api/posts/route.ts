import { z } from "zod";
import { getUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, sameOrigin } from "@/lib/http";
import { freshTikTokToken, queryCreatorInfo } from "@/lib/tiktok";

const schema = z.object({
  uploadId: z.uuid(), title: z.string().trim().min(1).max(100), caption: z.string().max(2200).default(""),
  scheduledAt: z.iso.datetime(), timezone: z.string().min(1).max(100), privacyLevel: z.string().min(1).max(60),
  disableComment: z.boolean(), disableDuet: z.boolean(), disableStitch: z.boolean(),
  commercialContent: z.boolean(), brandContent: z.boolean(), brandOrganic: z.boolean(), aigc: z.boolean(),
  videoCoverTimestampMs: z.number().int().nonnegative().default(0), consent: z.literal(true),
});

export async function GET(request: Request) {
  try {
    const user = await getUser(request);
    if (!user) return Response.json({ error: "AUTHENTICATION_REQUIRED" }, { status: 401 });
    const rows = await getDb()<{
      id: string; title: string; caption: string; scheduled_at: Date; published_at: Date | null; timezone: string; status: string;
      original_file_name: string; file_size_bytes: string | number; mime_type: string; last_error: string | null; retry_allowed: boolean; tiktok_post_id: string | null;
    }[]>`
      SELECT id, title, caption, scheduled_at, published_at, timezone, status, original_file_name, file_size_bytes, mime_type, last_error, retry_allowed, tiktok_post_id
      FROM scheduled_post WHERE user_id = ${user.id} ORDER BY scheduled_at ASC, created_at ASC`;
    return Response.json({ posts: rows.map(row => ({ id: row.id, title: row.title, caption: row.caption, scheduledAt: new Date(row.scheduled_at).toISOString(), publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null, timezone: row.timezone, status: row.status, fileName: row.original_file_name, size: Number(row.file_size_bytes), mimeType: row.mime_type, error: row.last_error, retryAllowed: row.retry_allowed, tiktokPostId: row.tiktok_post_id })) }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  try {
    const user = await getUser(request);
    if (!user) return Response.json({ error: "AUTHENTICATION_REQUIRED" }, { status: 401 });
    if (process.env.TIKTOK_CLIENT_DOMAIN_VERIFIED !== "true") return Response.json({ error: "TIKTOK_DOMAIN_NOT_VERIFIED" }, { status: 503 });
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "INVALID_POST", details: parsed.error.flatten().fieldErrors }, { status: 400 });
    const data = parsed.data;
    const at = new Date(data.scheduledAt);
    try { new Intl.DateTimeFormat("en", { timeZone: data.timezone }); } catch { return Response.json({ error: "INVALID_TIMEZONE" }, { status: 400 }); }
    if (at.getTime() < Date.now() + 60_000) return Response.json({ error: "SCHEDULE_MUST_BE_IN_FUTURE" }, { status: 400 });
    const { token, accountId, scopes } = await freshTikTokToken(user.id);
    if (!scopes.includes("video.publish")) return Response.json({ error: "PUBLISH_SCOPE_REQUIRED" }, { status: 403 });
    const creator = await queryCreatorInfo(token);
    if (creator.creator_can_post === false) return Response.json({ error: "CREATOR_POSTING_LIMIT_REACHED" }, { status: 429 });
    if (!creator.privacy_level_options.includes(data.privacyLevel)) return Response.json({ error: "PRIVACY_OPTION_UNAVAILABLE" }, { status: 400 });
    const clientAudited = process.env.TIKTOK_CLIENT_AUDITED === "true";
    if (!clientAudited && data.privacyLevel !== "SELF_ONLY") return Response.json({ error: "AUDIT_REQUIRES_PRIVATE_POSTS" }, { status: 400 });
    if (creator.comment_disabled && !data.disableComment || creator.duet_disabled && !data.disableDuet || creator.stitch_disabled && !data.disableStitch) return Response.json({ error: "CREATOR_SETTING_UNAVAILABLE" }, { status: 400 });
    if (data.commercialContent && !data.brandContent && !data.brandOrganic) return Response.json({ error: "DISCLOSURE_REQUIRED" }, { status: 400 });
    if (!data.commercialContent && (data.brandContent || data.brandOrganic)) return Response.json({ error: "DISCLOSURE_TOGGLE_REQUIRED" }, { status: 400 });
    if (data.brandContent && !["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS"].includes(data.privacyLevel)) return Response.json({ error: "BRANDED_CONTENT_REQUIRES_PUBLIC_OR_FRIENDS" }, { status: 400 });
    const db = getDb();
    const post = await db.begin(async tx => {
      await tx`SELECT id FROM app_user WHERE id = ${user.id} AND deleted_at IS NULL FOR UPDATE`;
      const [pending] = await tx<{ count: number }[]>`SELECT count(*)::int AS count FROM scheduled_post WHERE user_id = ${user.id} AND status IN ('scheduled', 'publishing', 'processing')`;
      if (pending.count >= 6) throw new Error("POST_LIMIT_REACHED");
      const [media] = await tx<{ id: string; object_key: string; original_file_name: string; mime_type: string; file_size_bytes: string | number; duration_seconds: number }[]>`
        SELECT id, object_key, original_file_name, mime_type, file_size_bytes, duration_seconds FROM media_upload
        WHERE id = ${data.uploadId} AND user_id = ${user.id} AND status = 'ready' AND expires_at > now() FOR UPDATE`;
      if (!media) throw new Error("UPLOAD_NOT_READY");
      if (media.duration_seconds > creator.max_video_post_duration_sec) throw new Error("VIDEO_DURATION_TOO_LONG");
      if (data.videoCoverTimestampMs > Math.max(0, Math.floor(media.duration_seconds * 1000) - 1)) throw new Error("INVALID_COVER_TIMESTAMP");
      const [created] = await tx<{ id: string }[]>`
        INSERT INTO scheduled_post (user_id, tiktok_account_id, media_upload_id, status, title, caption, scheduled_at, timezone, file_key, original_file_name, mime_type, file_size_bytes, duration_seconds, privacy_level, disable_comment, disable_duet, disable_stitch, commercial_content, brand_content_toggle, brand_organic_toggle, is_aigc, video_cover_timestamp_ms, consented_at, consent_version)
        VALUES (${user.id}, ${accountId}, ${media.id}, 'scheduled', ${data.title}, ${data.caption}, ${at.toISOString()}, ${data.timezone}, ${media.object_key}, ${media.original_file_name}, ${media.mime_type}, ${media.file_size_bytes}, ${media.duration_seconds}, ${data.privacyLevel}, ${data.disableComment}, ${data.disableDuet}, ${data.disableStitch}, ${data.commercialContent}, ${data.brandContent}, ${data.brandOrganic}, ${data.aigc}, ${data.videoCoverTimestampMs}, now(), 'v1') RETURNING id`;
      await tx`UPDATE media_upload SET status = 'attached' WHERE id = ${media.id}`;
      await tx`INSERT INTO publication_history (post_id, event, detail) VALUES (${created.id}, 'scheduled', ${tx.json({ consentVersion: "v1", consentedAt: new Date().toISOString() })})`;
      return created;
    });
    return Response.json({ id: post.id }, { status: 201, headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "POST_LIMIT_REACHED") return Response.json({ error: error.message }, { status: 409 });
    if (error instanceof Error && error.message === "UPLOAD_NOT_READY") return Response.json({ error: error.message }, { status: 409 });
    if (error instanceof Error && error.message === "VIDEO_DURATION_TOO_LONG") return Response.json({ error: error.message }, { status: 422 });
    if (error instanceof Error && error.message === "INVALID_COVER_TIMESTAMP") return Response.json({ error: error.message }, { status: 400 });
    return jsonError(error);
  }
}
