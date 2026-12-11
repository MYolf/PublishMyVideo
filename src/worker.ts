import { loadEnvConfig } from "@next/env";
import { createWriteStream } from "node:fs";
import { mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getDb } from "@/lib/db";
import { deleteObject, getBucket, getStorage, headObject } from "@/lib/storage";
import { freshTikTokToken, queryCreatorInfo, queryPublishStatus } from "@/lib/tiktok";
import { transcodeToTikTokH264 } from "@/lib/transcode";

loadEnvConfig(process.cwd());

type DuePost = {
  id: string; user_id: string; tiktok_account_id: string; tiktok_open_id: string; title: string; caption: string; privacy_level: string;
  disable_comment: boolean; disable_duet: boolean; disable_stitch: boolean; brand_content_toggle: boolean; brand_organic_toggle: boolean;
  is_aigc: boolean; file_key: string; mime_type: string; file_size_bytes: string | number; duration_seconds: number; publish_id: string | null;
  video_cover_timestamp_ms: number;
};

let stopping = false;

// Uploads whose codec is not supported by TikTok are queued with status 'transcoding'
// and converted to H.264 here. Single-process guard: the Set prevents the sequential
// loop from re-claiming a job that is already running.
const transcodingInFlight = new Set<string>();

async function processTranscoding() {
  const db = getDb();
  const [job] = await db<{ id: string; object_key: string }[]>`
    SELECT id, object_key FROM media_upload WHERE status = 'transcoding' AND expires_at > now() ORDER BY created_at LIMIT 1`;
  if (!job || transcodingInFlight.has(job.id)) return;
  transcodingInFlight.add(job.id);
  try {
    console.info("Converting media to TikTok-compatible H.264", { uploadId: job.id });
    const result = await transcodeToTikTokH264(job.object_key);
    await db`UPDATE media_upload SET status = 'ready', mime_type = ${result.mimeType}, file_size_bytes = ${result.sizeBytes}${result.durationMs !== null ? db`, duration_seconds = ${result.durationMs / 1000}` : db``} WHERE id = ${job.id} AND status = 'transcoding'`;
    console.info("Media conversion complete", { uploadId: job.id, bytes: result.sizeBytes, durationMs: result.durationMs });
  } catch (error) {
    console.error("Media conversion failed", { uploadId: job.id, reason: error instanceof Error ? error.message : "unknown" });
    await db`UPDATE media_upload SET status = 'deleted' WHERE id = ${job.id} AND status = 'transcoding'`;
  } finally {
    transcodingInFlight.delete(job.id);
  }
}

async function claimDuePost() {
  const db = getDb();
  return db.begin(async tx => {
    const [post] = await tx<DuePost[]>`
      SELECT p.id, p.user_id, p.tiktok_account_id, a.open_id AS tiktok_open_id, p.title, p.caption, p.privacy_level, p.disable_comment, p.disable_duet, p.disable_stitch,
        p.brand_content_toggle, p.brand_organic_toggle, p.is_aigc, p.file_key, p.mime_type, p.file_size_bytes, p.duration_seconds, p.publish_id, p.video_cover_timestamp_ms
      FROM scheduled_post p JOIN tiktok_account a ON a.id = p.tiktok_account_id
      WHERE p.status = 'scheduled' AND p.scheduled_at <= now() AND a.revoked_at IS NULL
      ORDER BY p.scheduled_at, p.created_at FOR UPDATE OF p SKIP LOCKED LIMIT 1`;
    if (!post) return null;
    await tx`UPDATE scheduled_post SET status = 'publishing', updated_at = now() WHERE id = ${post.id}`;
    await tx`INSERT INTO publication_history (post_id, event) VALUES (${post.id}, 'publishing_started')`;
    return post;
  });
}

async function failPost(post: DuePost, message: string, ambiguous = false, retryable = true) {
  const db = getDb();
  if (post.publish_id) {
    await db`UPDATE scheduled_post SET status = 'processing', last_error = ${message.slice(0, 500)}, updated_at = now() WHERE id = ${post.id} AND status = 'publishing'`;
    await db`INSERT INTO publication_history (post_id, event, detail) VALUES (${post.id}, 'processing_reconciliation', ${db.json({ message: message.slice(0, 500) })})`;
    return;
  }
  await db`UPDATE scheduled_post SET status = 'failed', last_error = ${message.slice(0, 500)}, failure_expires_at = now() + interval '30 days', retry_allowed = ${retryable && !ambiguous}, updated_at = now() WHERE id = ${post.id} AND status = 'publishing'`;
  await db`INSERT INTO publication_history (post_id, event, detail) VALUES (${post.id}, 'failed', ${db.json({ message: message.slice(0, 500) })})`;
}

async function publish(post: DuePost) {
  const db = getDb();
  const { token, scopes } = await freshTikTokToken(post.user_id, post.tiktok_account_id);
  if (!scopes.includes("video.publish")) throw new Error("video.publish scope is no longer authorized");
  const creator = await queryCreatorInfo(token);
  if (creator.creator_can_post === false) throw new Error("TikTok indique que ce compte a atteint sa limite de publications pour aujourd’hui. Relancez la publication plus tard.");
  const clientAudited = process.env.TIKTOK_CLIENT_AUDITED === "true";
  if (!clientAudited && post.privacy_level !== "SELF_ONLY") throw new Error("Unreviewed TikTok clients must publish in SELF_ONLY visibility");
  if (post.duration_seconds > creator.max_video_post_duration_sec) throw new Error("Video duration exceeds the creator account's current limit");
  if (!creator.privacy_level_options.includes(post.privacy_level)) throw new Error("The selected privacy setting is no longer available");
  if ((creator.comment_disabled && !post.disable_comment) || (creator.duet_disabled && !post.disable_duet) || (creator.stitch_disabled && !post.disable_stitch)) throw new Error("The creator account's interaction settings have changed");
  if (post.brand_content_toggle && !["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS"].includes(post.privacy_level)) throw new Error("Branded content must be visible to Everyone or Friends");
  if (!clientAudited) {
    const retryAt = await reserveUnauditedCreator(post.tiktok_open_id);
    if (retryAt) {
      const message = "This TikTok app is not audited yet. Publishing is limited to five creators per 24 hours; this post has been deferred.";
      await db`UPDATE scheduled_post SET status = 'scheduled', scheduled_at = ${retryAt}, last_error = ${message}, updated_at = now() WHERE id = ${post.id} AND status = 'publishing'`;
      await db`INSERT INTO publication_history (post_id, event, detail) VALUES (${post.id}, 'deferred_creator_cap', ${db.json({ retryAt: retryAt.toISOString() })})`;
      return;
    }
  }

  // TikTok's cover/thumbnail pipeline is dependable with FILE_UPLOAD (the documented
  // pairing for video_cover_timestamp_ms); PULL_FROM_URL often comes out with a gray
  // or missing profile cover. The worker therefore streams the bytes to TikTok itself.
  const remote = await headObject(post.file_key);
  const videoSize = Number(remote.ContentLength);
  if (!Number.isFinite(videoSize) || videoSize <= 0) throw new Error("La vidéo n’est plus disponible dans le stockage privé");
  const megabyte = 1024 * 1024;
  // TikTok chunk rules (Media Transfer guide): videos below 5 MB are sent whole;
  // anything bigger is split into sequential chunks of at most 32 MiB, well inside the
  // documented 5–64 MB per-chunk envelope. total_chunk_count is video_size divided by
  // chunk_size ROUNDED DOWN — the trailing bytes belong to the final chunk, which may
  // exceed chunk_size (up to 128 MB). Math.ceil here was rejected by TikTok's validator
  // with invalid_params "The total chunk count is invalid" on every multi-chunk video,
  // which only surfaced once a file crossed the single-chunk threshold.
  const chunkSize = Math.min(32 * megabyte, videoSize);
  const totalChunks = Math.floor(videoSize / chunkSize);
  let initResponse: Response;
  try { initResponse = await fetch("https://open.tiktokapis.com/v2/post/publish/video/init/", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=UTF-8" },
    body: JSON.stringify({
      post_info: {
        title: post.caption.trim() || post.title.trim(),
        privacy_level: post.privacy_level,
        disable_comment: post.disable_comment,
        disable_duet: post.disable_duet,
        disable_stitch: post.disable_stitch,
        brand_content_toggle: post.brand_content_toggle,
        brand_organic_toggle: post.brand_organic_toggle,
        is_aigc: post.is_aigc,
        video_cover_timestamp_ms: Math.max(0, Math.min(post.video_cover_timestamp_ms, Math.max(0, Math.floor(post.duration_seconds * 1000) - 1))),
      },
      source_info: { source: "FILE_UPLOAD", video_size: videoSize, chunk_size: chunkSize, total_chunk_count: totalChunks },
    }),
    cache: "no-store", signal: AbortSignal.timeout(30_000),
  }); } catch { throw new Error("INIT_OUTCOME_UNKNOWN: TikTok did not return a confirmation. Automatic retry stopped to prevent a duplicate."); }
  const init = await initResponse.json() as { data?: { publish_id?: string; upload_url?: string }; error?: { code?: string; message?: string } };
  if (initResponse.status >= 500) throw new Error("INIT_OUTCOME_UNKNOWN: TikTok did not return a confirmation. Automatic retry stopped to prevent a duplicate.");
  // TikTok's error message names the offending field ("The total chunk count is
  // invalid") — keep it, not just the code, or failures are undiagnosable from the
  // post's last_error alone.
  if (!initResponse.ok || init.error?.code !== "ok" || !init.data?.publish_id || !init.data.upload_url) {
    const detail = init.error?.message ? `: ${init.error.message}` : "";
    throw new Error(`TikTok initialization failed (${init.error?.code || initResponse.status}${detail})`);
  }
  post.publish_id = init.data.publish_id;
  await db`UPDATE scheduled_post SET publish_id = ${post.publish_id}, updated_at = now() WHERE id = ${post.id} AND status = 'publishing'`;
  await db`INSERT INTO publication_history (post_id, event, detail) VALUES (${post.id}, 'tiktok_media_requested', ${db.json({ publishId: post.publish_id, transport: "FILE_UPLOAD", chunks: totalChunks })})`;

  // Download the private object locally, then PUT the chunks sequentially. A failure
  // here means TikTok never received the media: the post goes straight back to a
  // user-retryable failure instead of waiting on a status that will never arrive.
  const directory = await mkdtemp(path.join(tmpdir(), "pmv-upload-"));
  const filePath = path.join(directory, "video.bin");
  try {
    const object = await getStorage().send(new GetObjectCommand({ Bucket: getBucket(), Key: post.file_key }));
    if (!object.Body) throw new Error("STORAGE_OBJECT_MISSING");
    await pipeline(object.Body as unknown as NodeJS.ReadableStream, createWriteStream(filePath));
    const file = await open(filePath, "r");
    try {
      for (let index = 0; index < totalChunks; index++) {
        const first = index * chunkSize;
        // Non-final chunks are exactly chunk_size bytes; the final one carries every
        // trailing byte up to the end of the file (TikTok allows it up to 128 MB).
        const last = index === totalChunks - 1 ? videoSize - 1 : first + chunkSize - 1;
        const length = last - first + 1;
        const buffer = Buffer.alloc(length);
        await file.read(buffer, 0, length, first);
        const response = await fetch(init.data.upload_url, {
          method: "PUT",
          headers: { "content-type": post.mime_type || "video/mp4", "content-length": String(length), "content-range": `bytes ${first}-${last}/${videoSize}` },
          body: buffer, cache: "no-store", signal: AbortSignal.timeout(600_000),
        });
        if (response.status !== 201 && response.status !== 206 && response.status !== 200) {
          const detail = await response.text().catch(() => "");
          throw new Error(`TikTok upload failed (chunk ${index + 1}/${totalChunks}, HTTP ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ""})`);
        }
        // Long uploads must not look stale to recoverStale while chunks are in flight.
        await db`UPDATE scheduled_post SET updated_at = now() WHERE id = ${post.id}`;
      }
    } finally { await file.close(); }
  } catch (error) {
    const reason = error instanceof Error ? error.message : "TikTok upload failed";
    console.error("Scheduled post upload failed", { postId: post.id, reason });
    await db`UPDATE scheduled_post SET status = 'failed', last_error = ${reason.slice(0, 500)}, failure_expires_at = now() + interval '30 days', retry_allowed = true, updated_at = now() WHERE id = ${post.id} AND status = 'publishing'`;
    await db`INSERT INTO publication_history (post_id, event, detail) VALUES (${post.id}, 'failed', ${db.json({ message: reason.slice(0, 500) })})`;
    return;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }

  await db`UPDATE scheduled_post SET status = 'processing', updated_at = now(), last_error = null WHERE id = ${post.id} AND status = 'publishing'`;
  await db`INSERT INTO publication_history (post_id, event) VALUES (${post.id}, 'tiktok_media_uploaded')`;
}

async function reserveUnauditedCreator(openId: string): Promise<Date | null> {
  const db = getDb();
  return db.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(72930411)`;
    const [existing] = await tx<{ open_id: string }[]>`SELECT open_id FROM tiktok_creator_window WHERE open_id = ${openId} AND reserved_at > now() - interval '24 hours' LIMIT 1`;
    if (existing) return null;
    const [count] = await tx<{ count: number }[]>`SELECT count(*)::int AS count FROM tiktok_creator_window WHERE reserved_at > now() - interval '24 hours'`;
    if (count.count >= 5) {
      const [oldest] = await tx<{ reserved_at: Date }[]>`SELECT min(reserved_at) AS reserved_at FROM tiktok_creator_window WHERE reserved_at > now() - interval '24 hours'`;
      return new Date(new Date(oldest.reserved_at).getTime() + 24 * 60 * 60 * 1000 + 1000);
    }
    await tx`INSERT INTO tiktok_creator_window (open_id, reserved_at) VALUES (${openId}, now()) ON CONFLICT (open_id) DO UPDATE SET reserved_at = now()`;
    return null;
  });
}

async function pollProcessing() {
  const db = getDb();
  const post = await db.begin(async tx => {
    const [row] = await tx<{ id: string; user_id: string; tiktok_account_id: string; publish_id: string }[]>`
      SELECT id, user_id, tiktok_account_id, publish_id FROM scheduled_post
      WHERE status = 'processing' AND publish_id IS NOT NULL AND updated_at < now() - interval '30 seconds'
      ORDER BY updated_at FOR UPDATE SKIP LOCKED LIMIT 1`;
    if (!row) return null;
    await tx`UPDATE scheduled_post SET updated_at = now() WHERE id = ${row.id}`;
    return row;
  });
  if (!post) return;
  try {
    const { token } = await freshTikTokToken(post.user_id, post.tiktok_account_id);
    const state = await queryPublishStatus(token, post.publish_id);
    if (state.status === "PUBLISH_COMPLETE") {
      // TikTok only returns the post id once the post is public and moderation-approved;
      // for SELF_ONLY posts it stays null, which is expected while the app is unaudited.
      const tiktokPostId = state.publicaly_available_post_id?.[0] ?? null;
      await db`UPDATE scheduled_post SET status = 'published', published_at = now(), tiktok_post_id = ${tiktokPostId}, last_error = null, updated_at = now() WHERE id = ${post.id} AND status = 'processing'`;
      await db`UPDATE media_upload SET status = 'deleted' WHERE id = (SELECT media_upload_id FROM scheduled_post WHERE id = ${post.id})`;
      await db`INSERT INTO publication_history (post_id, event, detail) VALUES (${post.id}, 'published', ${db.json({ confirmedByTikTok: true, tiktokPostId })})`;
      await cleanupPublished();
    } else if (state.status === "FAILED") {
      const reason = state.fail_reason || "TikTok could not publish this video";
      const retryAllowed = !["auth_removed", "spam_risk_user_banned_from_posting", "spam_risk_too_many_posts", "spam_risk_text", "spam_risk"].includes(reason);
      await db`UPDATE scheduled_post SET status = 'failed', last_error = ${reason.slice(0, 500)}, failure_expires_at = now() + interval '30 days', retry_allowed = ${retryAllowed}, updated_at = now() WHERE id = ${post.id} AND status = 'processing'`;
      await db`INSERT INTO publication_history (post_id, event, detail) VALUES (${post.id}, 'failed', ${db.json({ message: reason })})`;
    } else {
      await db`UPDATE scheduled_post SET updated_at = now() WHERE id = ${post.id}`;
    }
  } catch (error) {
    await db`UPDATE scheduled_post SET last_error = ${error instanceof Error ? error.message.slice(0, 500) : "Status check failed"}, updated_at = now() WHERE id = ${post.id} AND status = 'processing'`;
  }
}

async function cleanupPublished() {
  const db = getDb();
  const rows = await db<{ id: string; file_key: string }[]>`SELECT id, file_key FROM scheduled_post WHERE status = 'published' AND file_key IS NOT NULL LIMIT 10`;
  for (const row of rows) {
    try { await deleteObject(row.file_key); await db`UPDATE scheduled_post SET file_key = null WHERE id = ${row.id} AND status = 'published'`; }
    catch (error) { console.error("Published media cleanup will retry", { postId: row.id, error: error instanceof Error ? error.message : "unknown" }); }
  }
}

async function cleanupExpiredMedia() {
  const db = getDb();
  // Lignes expirées ou marquées 'deleted' : l'objet est supprimé du stockage puis la
  // ligne passe en 'purged' (état final) pour ne plus jamais être re-sélectionnée.
  // Le tri sur expires_at garantit une progression déterministe du rattrapage.
  const rows = await db<{ id: string; object_key: string }[]>`
    SELECT id, object_key FROM media_upload
    WHERE (status IN ('uploading', 'transcoding', 'ready') AND expires_at <= now()) OR status = 'deleted'
    ORDER BY expires_at LIMIT 10`;
  for (const row of rows) {
    try { await deleteObject(row.object_key); await db`UPDATE media_upload SET status = 'purged' WHERE id = ${row.id}`; }
    catch (error) { console.error("Expired media cleanup will retry", { mediaId: row.id, error: error instanceof Error ? error.message : "unknown" }); }
  }
  const failed = await db<{ id: string; file_key: string }[]>`SELECT id, file_key FROM scheduled_post WHERE status = 'failed' AND failure_expires_at <= now() AND file_key IS NOT NULL LIMIT 10`;
  for (const row of failed) {
    try { await deleteObject(row.file_key); await db`UPDATE scheduled_post SET file_key = null WHERE id = ${row.id} AND status = 'failed'`; }
    catch (error) { console.error("Failed video cleanup will retry", { postId: row.id, error: error instanceof Error ? error.message : "unknown" }); }
  }
}

async function cleanupDeletedAccounts() {
  const db = getDb();
  const users = await db<{ id: string }[]>`SELECT id FROM app_user WHERE deleted_at IS NOT NULL LIMIT 10`;
  for (const user of users) {
    const rows = await db<{ object_key: string }[]>`
      SELECT object_key FROM media_upload WHERE user_id = ${user.id}
      UNION SELECT file_key AS object_key FROM scheduled_post WHERE user_id = ${user.id} AND file_key IS NOT NULL`;
    let failed = false;
    for (const key of new Set(rows.map(row => row.object_key))) {
      try { await deleteObject(key); } catch { failed = true; }
    }
    if (!failed) await db`DELETE FROM app_user WHERE id = ${user.id} AND deleted_at IS NOT NULL`;
  }
}

async function recoverStale() {
  const db = getDb();
  await db`UPDATE scheduled_post SET status = CASE WHEN publish_id IS NULL THEN 'failed' ELSE 'processing' END,
    last_error = CASE WHEN publish_id IS NULL THEN 'Publication outcome could not be confirmed; automatic retry stopped to prevent duplicate posting.' ELSE last_error END,
    retry_allowed = false,
    failure_expires_at = CASE WHEN publish_id IS NULL THEN now() + interval '30 days' ELSE failure_expires_at END,
    updated_at = now() WHERE status = 'publishing' AND updated_at < now() - interval '15 minutes'`;
}

const STALE_PROCESSING_ERROR = "TikTok n'a jamais confirmé le résultat de cette publication (aucune réponse depuis 24 h). Elle est marquée échouée pour libérer le quota ; replanifiez une nouvelle vidéo si nécessaire.";

// Un post 'processing' sans aucun événement d'historique depuis 24 h est mort : chaque
// entrée en 'processing' écrit un événement à la seconde près, et le polling TikTok qui
// progresse finit toujours par un événement terminal. Restent les cas où TikTok ne
// répond plus ou répond en erreur en boucle : sans cette garde, le post occuperait le
// quota de 6 posts pour toujours (pollProcessing rafraîchit updated_at, donc il ne peut
// pas servir de marqueur). retry_allowed = false comme pour INIT_OUTCOME_UNKNOWN :
// l'issue réelle est inconnue, un nouveau publish_id pourrait doubler la publication.
async function failStaleProcessing() {
  const db = getDb();
  const rows = await db<{ id: string }[]>`
    UPDATE scheduled_post SET status = 'failed', last_error = ${STALE_PROCESSING_ERROR.slice(0, 500)},
      retry_allowed = false, failure_expires_at = now() + interval '30 days', updated_at = now()
    WHERE status = 'processing'
      AND NOT EXISTS (SELECT 1 FROM publication_history h WHERE h.post_id = scheduled_post.id AND h.created_at > now() - interval '24 hours')
    RETURNING id`;
  for (const row of rows) {
    await db`INSERT INTO publication_history (post_id, event, detail) VALUES (${row.id}, 'failed', ${db.json({ message: "stale_processing_no_tiktok_confirmation" })})`;
    console.error("Processing post failed after 24h without TikTok confirmation", { postId: row.id });
  }
}

async function runOnce() {
  const db = getDb();
  const post = await claimDuePost();
  if (post) {
    try { await publish(post); }
    catch (error) {
      const reason = error instanceof Error ? error.message : "Unexpected publishing failure";
      console.error("Scheduled post failed", { postId: post.id, reason });
      await failPost(post, reason, reason.startsWith("INIT_OUTCOME_UNKNOWN"), !reason.startsWith("INIT_OUTCOME_UNKNOWN"));
    }
  }
  await processTranscoding();
  await pollProcessing();
  await recoverStale();
  await failStaleProcessing();
  await cleanupPublished();
  await cleanupExpiredMedia();
  await cleanupDeletedAccounts();
  await db`DELETE FROM app_session WHERE expires_at < now()`;
  await db`DELETE FROM rate_limit_bucket WHERE window_started_at < now() - interval '2 days'`;
  await db`DELETE FROM tiktok_creator_window WHERE reserved_at < now() - interval '24 hours'`;
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required to run the publishing worker");
  console.info("Publish My Vidéo worker started; polling the durable PostgreSQL schedule");
  // Under GitHub Actions the worker runs on a cron schedule with WORKER_MAX_RUNTIME_MS
  // set: once the deadline passes, no new iteration starts so the job ends by itself
  // instead of being killed by the runner. An iteration already in flight always runs
  // to completion (chunk uploads and ffmpeg carry their own timeouts), and every step
  // is resumable from the database for the next run. Unset = run forever (local/VPS).
  const maxRuntimeMs = Number(process.env.WORKER_MAX_RUNTIME_MS || 0);
  const startedAt = Date.now();
  while (!stopping) {
    if (maxRuntimeMs > 0 && Date.now() - startedAt >= maxRuntimeMs) {
      console.info("Worker runtime window reached; exiting cleanly", { ranMs: Date.now() - startedAt });
      break;
    }
    try { await runOnce(); } catch (error) { console.error("Worker iteration failed", error); }
    await new Promise(resolve => setTimeout(resolve, Number(process.env.WORKER_POLL_INTERVAL_MS || 5000)));
  }
  await getDb().end({ timeout: 5 });
}

process.on("SIGINT", () => { stopping = true; });
process.on("SIGTERM", () => { stopping = true; });
main().catch(error => { console.error("Worker could not start", error); process.exitCode = 1; });
