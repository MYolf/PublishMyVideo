import { getDb } from "@/lib/db";
import { signMediaGrant, safeEqual } from "@/lib/security";
import { getObject, headObject } from "@/lib/storage";

// TikTok requires a verification file to be reachable under the URL prefix it pulls
// videos from. Keep entries in sync with the matching files in public/, which serve the
// domain root; the handler below also exposes them under /api/tiktok/media/.
const TIKTOK_VERIFICATION_FILES: Record<string, string> = {
  "tiktokjo94nA5GQOTpd8O53lNXxwakxyLhEhGe.txt": "tiktok-developers-site-verification=jo94nA5GQOTpd8O53lNXxwakxyLhEhGe",
  "tiktoktdMxx6g3igPyMdsslo4KRk1esncDve3o.txt": "tiktok-developers-site-verification=tdMxx6g3igPyMdsslo4KRk1esncDve3o",
};

function verificationResponse(id: string, headOnly: boolean) {
  const content = /^tiktok[\w-]+\.txt$/.test(id) ? TIKTOK_VERIFICATION_FILES[id] : undefined;
  if (!content) return null;
  return new Response(headOnly ? null : content, { headers: { "content-type": "text/plain", "cache-control": "no-store" } });
}

async function media(request: Request, context: RouteContext<"/api/tiktok/media/[id]">, headOnly: boolean) {
  try {
    const { id } = await context.params;
    const verification = verificationResponse(id, headOnly);
    if (verification) return verification;
    const url = new URL(request.url);
    const expiresAt = Number(url.searchParams.get("exp"));
    const signature = url.searchParams.get("sig") || "";
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now() || expiresAt > Date.now() + 61 * 60 * 1000) return new Response("Link expired", { status: 403 });
    const db = getDb();
    // TikTok may start pulling the video as soon as init returns, before the worker has
    // stored the publish_id; the HMAC signature carried in the URL authorizes the fetch.
    const [post] = await db<{ file_key: string; mime_type: string; file_size_bytes: string | number; status: string }[]>`
      SELECT file_key, mime_type, file_size_bytes, status FROM scheduled_post WHERE id = ${id} LIMIT 1`;
    if (!post || !post.file_key || !["publishing", "processing"].includes(post.status) || !safeEqual(signMediaGrant(id, post.file_key, expiresAt), signature)) return new Response("Not found", { status: 404 });
    const range = request.headers.get("range") || undefined;
    const object = headOnly ? await headObject(post.file_key) : await getObject(post.file_key, range);
    const headers = new Headers({
      "content-type": post.mime_type,
      "content-length": String(headOnly ? object.ContentLength ?? post.file_size_bytes : object.ContentLength ?? post.file_size_bytes),
      "accept-ranges": "bytes",
      "cache-control": "private, no-store, max-age=0",
      "x-content-type-options": "nosniff",
    });
    if (!headOnly && "ContentRange" in object && object.ContentRange) headers.set("content-range", object.ContentRange);
    const body = !headOnly && "Body" in object && object.Body ? object.Body.transformToWebStream() : null;
    return new Response(body, { status: !headOnly && range && "ContentRange" in object && object.ContentRange ? 206 : 200, headers });
  } catch {
    return new Response("Media unavailable", { status: 503, headers: { "cache-control": "no-store" } });
  }
}

export async function GET(request: Request, context: RouteContext<"/api/tiktok/media/[id]">) { return media(request, context, false); }
export async function HEAD(request: Request, context: RouteContext<"/api/tiktok/media/[id]">) { return media(request, context, true); }
