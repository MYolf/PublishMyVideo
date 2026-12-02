import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getBucket, getStorage } from "@/lib/storage";

// TikTok's Content Posting API officially supports H.264 (recommended), H.265, VP8 and VP9.
// Files outside this list (typically AV1 exports) can pass ingestion and even play, but
// TikTok then fails to extract a proper cover frame, leaving broken thumbnails on the
// creator profile. We validate the real codec of the uploaded bytes before scheduling.

const MP4_VIDEO_CODECS = new Set(["avc1", "avc3", "hvc1", "hev1"]);
const WEBM_VIDEO_CODECS = new Set(["V_VP8", "V_VP9"]);
const CONTAINER_BOXES = new Set(["moov", "trak", "mdia", "minf", "stbl"]);

async function fetchChunk(key: string, start: number, end: number) {
  const response = await getStorage().send(new GetObjectCommand({ Bucket: getBucket(), Key: key, Range: `bytes=${start}-${Math.max(start, end)}` }));
  return Buffer.from(await response.Body!.transformToByteArray());
}

function readBoxHeader(buf: Buffer, offset: number, end: number) {
  if (offset + 8 > end) return null;
  let size = buf.readUInt32BE(offset);
  const type = buf.toString("latin1", offset + 4, offset + 8);
  let header = 8;
  if (size === 1) {
    if (offset + 16 > end) return null;
    size = Number(buf.readBigUInt64BE(offset + 8));
    header = 16;
  } else if (size === 0) {
    size = end - offset;
  }
  if (size < header) return null;
  return { type, size, header };
}

// Walks ISO base media boxes (MP4/MOV) inside one moov box and returns the sample
// description fourcc of the track whose handler is "vide". The hdlr box that declares
// the track type is a sibling of minf inside mdia, so its value is kept while walking
// and passed down when recursing into containers. Returns null when the buffer does
// not contain a complete, readable video track description.
function walkForVideoCodec(buf: Buffer, start: number, end: number, inheritedHandler: string | null): string | null {
  let handler = inheritedHandler;
  let offset = start;
  while (offset + 8 <= end) {
    const box = readBoxHeader(buf, offset, end);
    if (!box) return null;
    const innerStart = offset + box.header;
    const innerEnd = Math.min(offset + box.size, end);
    if (box.type === "hdlr" && innerStart + 12 <= innerEnd) {
      // hdlr: version/flags (4) + pre_defined (4) + handler_type (4) — a leaf box.
      handler = buf.toString("latin1", innerStart + 8, innerStart + 12);
    } else if (box.type === "stsd" && handler === "vide") {
      // stsd: version/flags (4) + entry_count (4), then sample entries
      const count = buf.readUInt32BE(innerStart + 4);
      const entry = innerStart + 8;
      for (let i = 0; i < count && entry + 8 <= innerEnd; i++) {
        const entrySize = buf.readUInt32BE(entry);
        if (entrySize < 8) break;
        return buf.toString("latin1", entry + 4, entry + 8);
      }
      return null;
    } else if (CONTAINER_BOXES.has(box.type)) {
      const found = walkForVideoCodec(buf, innerStart, innerEnd, handler);
      if (found) return found;
    }
    if (box.size <= 0) return null;
    offset += box.size;
  }
  return null;
}

function findMoovFromTopLevel(buf: Buffer) {
  let offset = 0;
  while (offset + 8 <= buf.length) {
    const box = readBoxHeader(buf, offset, buf.length);
    if (!box) return null;
    if (box.type === "moov" && offset + box.size <= buf.length) return { start: offset + box.header, end: offset + box.size };
    if (box.size <= 0) return null;
    offset += box.size;
  }
  return null;
}

// In non-faststart files moov sits at the very end, so the tail chunk does not begin
// at a box boundary: scan for the "moov" signature and validate the candidate box.
function findMoovInTail(buf: Buffer) {
  for (let i = 4; i + 8 <= buf.length; i++) {
    if (buf.toString("latin1", i, i + 4) !== "moov") continue;
    const box = readBoxHeader(buf, i - 4, buf.length);
    if (!box || box.type !== "moov" || i - 4 + box.size > buf.length) continue;
    const codec = walkForVideoCodec(buf, i - 4 + box.header, i - 4 + box.size, null);
    if (codec) return { start: i - 4 + box.header, end: i - 4 + box.size };
  }
  return null;
}

function detectWebmCodec(buf: Buffer): string | null {
  if (buf.includes("V_VP8")) return "V_VP8";
  if (buf.includes("V_VP9")) return "V_VP9";
  if (buf.includes("V_AV1")) return "V_AV1";
  return null;
}

// Returns the codec identifier of the video track stored in the object, or null
// when it cannot be determined from the readable chunks.
export async function detectVideoCodec(key: string, mimeType: string, sizeBytes: number): Promise<string | null> {
  if (mimeType === "video/webm") {
    const head = await fetchChunk(key, 0, Math.min(sizeBytes - 1, 512 * 1024 - 1));
    return detectWebmCodec(head);
  }
  const head = await fetchChunk(key, 0, Math.min(sizeBytes - 1, 256 * 1024 - 1));
  const headMoov = findMoovFromTopLevel(head);
  if (headMoov) return walkForVideoCodec(head, headMoov.start, headMoov.end, null);
  if (sizeBytes > head.length) {
    const tailStart = Math.max(0, sizeBytes - 1024 * 1024);
    const tail = await fetchChunk(key, tailStart, sizeBytes - 1);
    const tailMoov = findMoovInTail(tail);
    if (tailMoov) return walkForVideoCodec(tail, tailMoov.start, tailMoov.end, null);
  }
  return null;
}

// Throws when the uploaded file's real codec is not one TikTok documents support for.
export async function ensureTikTokCompatibleVideo(key: string, mimeType: string, sizeBytes: number) {
  const codec = await detectVideoCodec(key, mimeType, sizeBytes);
  if (!codec) throw new Error("VIDEO_CODEC_UNREADABLE");
  const allowed = mimeType === "video/webm" ? WEBM_VIDEO_CODECS : MP4_VIDEO_CODECS;
  if (!allowed.has(codec)) throw new Error(`UNSUPPORTED_VIDEO_CODEC:${codec}`);
  return codec;
}
