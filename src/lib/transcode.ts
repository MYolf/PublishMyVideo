import { execFile as execFileCallback } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import ffmpegPath from "ffmpeg-static";
import { getBucket, getStorage } from "@/lib/storage";

const execFile = promisify(execFileCallback);

export type TranscodeResult = { sizeBytes: number; mimeType: string; durationMs: number | null };

// Converts any readable input into TikTok's safest profile: MP4 / H.264 / 8-bit yuv420p /
// AAC, with the moov atom up front. Resolution, frame rate and duration are preserved;
// CRF 18 keeps the video visually lossless. AV1 sources are often 10-bit, and TikTok's
// thumbnail pipeline only handles standard 8-bit profiles, so -pix_fmt is essential.
// Videos produced by download and AI-avatar tools additionally carry quirks TikTok
// chokes on: extra cover-art video tracks (skipped by mapping only the first video
// stream), chapters and stale metadata (stripped), and odd dimensions (rounded to even).
function runFfmpeg(inputPath: string, outputPath: string) {
  const args = [
    "-hide_banner", "-loglevel", "error",
    "-i", inputPath,
    "-map", "0:v:0", "-map", "0:a?",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
    "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
    "-movflags", "+faststart", "-avoid_negative_ts", "make_zero",
    "-c:a", "aac", "-b:a", "160k",
    "-map_metadata", "-1", "-map_chapters", "-1",
    "-y", outputPath,
  ];
  return execFile(ffmpegPath!, args, { timeout: 10 * 60 * 1000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
}

// ffmpeg exits non-zero on a bare -i probe, printing the container summary (including
// the duration) on stderr. Parses that line; returns null when it cannot be determined.
async function probeDurationMs(filePath: string): Promise<number | null> {
  try {
    await execFile(ffmpegPath!, ["-hide_banner", "-i", filePath], { windowsHide: true, maxBuffer: 1024 * 1024 });
    return null;
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr || "";
    const match = /Duration:\s*(\d+):(\d+):([\d.]+)/.exec(stderr);
    if (!match) return null;
    return Math.round((Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])) * 1000);
  }
}

// Downloads the object from private storage, converts it in a temporary directory and
// overwrites the same key with the converted file. Returns the new size and MIME type.
export async function transcodeToTikTokH264(key: string): Promise<TranscodeResult> {
  if (!ffmpegPath) throw new Error("FFMPEG_UNAVAILABLE");
  const directory = await mkdtemp(path.join(tmpdir(), "pmv-transcode-"));
  const inputPath = path.join(directory, "input.bin");
  const outputPath = path.join(directory, "output.mp4");
  try {
    const object = await getStorage().send(new GetObjectCommand({ Bucket: getBucket(), Key: key }));
    if (!object.Body) throw new Error("TRANSCODE_SOURCE_MISSING");
    // In the Node runtime the SDK's Body is a standard Readable; the union type just
    // does not line up with stream/promises overloads.
    await pipeline(object.Body as unknown as NodeJS.ReadableStream, createWriteStream(inputPath));
    await runFfmpeg(inputPath, outputPath);
    const { size } = await stat(outputPath);
    if (size <= 0) throw new Error("TRANSCODE_EMPTY_OUTPUT");
    await getStorage().send(new PutObjectCommand({ Bucket: getBucket(), Key: key, Body: createReadStream(outputPath), ContentType: "video/mp4" }));
    // The converted file is the one TikTok will decode, so its measured duration is the
    // authoritative one: the client-reported duration of the original file can drift
    // after a re-encode, which would silently invalidate the chosen cover timestamp.
    const durationMs = await probeDurationMs(outputPath);
    return { sizeBytes: size, mimeType: "video/mp4", durationMs };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
