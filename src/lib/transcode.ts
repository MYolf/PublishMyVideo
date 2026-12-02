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

export type TranscodeResult = { sizeBytes: number; mimeType: string };

// Converts any readable input into TikTok's safest profile: MP4 / H.264 / 8-bit yuv420p /
// AAC, with the moov atom up front. Resolution, frame rate and duration are preserved;
// CRF 18 keeps the video visually lossless. AV1 sources are often 10-bit, and TikTok's
// thumbnail pipeline only handles standard 8-bit profiles, so -pix_fmt is essential.
function runFfmpeg(inputPath: string, outputPath: string) {
  const args = [
    "-hide_banner", "-loglevel", "error",
    "-i", inputPath,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
    "-movflags", "+faststart",
    "-c:a", "aac", "-b:a", "160k",
    "-y", outputPath,
  ];
  return execFile(ffmpegPath!, args, { timeout: 10 * 60 * 1000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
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
    return { sizeBytes: size, mimeType: "video/mp4" };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
