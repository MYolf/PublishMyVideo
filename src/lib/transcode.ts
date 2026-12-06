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
// AAC, with the moov atom up front. Frame rate and duration are preserved. AV1 sources
// are often 10-bit, and TikTok's thumbnail pipeline only handles standard 8-bit
// profiles, so both paths convert to nv12/yuv420p. Videos produced by download and
// AI-avatar tools additionally carry quirks TikTok chokes on: extra cover-art video
// tracks (skipped by mapping only the first video stream), chapters and stale metadata
// (stripped), and odd dimensions (rounded to even).
//
// Output is also fitted inside TikTok's 1080p canvas (1080x1920 portrait, 1920x1080
// landscape, never upscaled): TikTok recompresses everything to ~1080p anyway, so
// 4K output only made conversion, storage and the chunked upload to TikTok several
// times slower and larger for no visible gain.
//
// The w/h values are scale expressions, and the filtergraph grammar treats ',' as a
// filter separator: an unquoted "if(gt(iw,ih),1920,1080)" therefore dies at parse time
// with "No option name near 'if(gt(iw'". Single quotes neutralize the separator, and
// execFile passes arguments without a shell, so the quotes reach FFmpeg's filtergraph
// parser verbatim. The min() halves honor the "never upscaled" promise above: a video
// already inside the canvas keeps its exact dimensions.
const SCALE_WIDTH = "'if(gt(iw,ih),min(iw,1920),min(iw,1080))'";
const SCALE_HEIGHT = "'if(gt(iw,ih),min(ih,1080),min(ih,1920))'";
const SCALE_CPU = `scale=w=${SCALE_WIDTH}:h=${SCALE_HEIGHT}:force_original_aspect_ratio=decrease:force_divisible_by=2`;

const COMMON_ARGS = [
  "-map", "0:v:0", "-map", "0:a?",
  "-movflags", "+faststart", "-avoid_negative_ts", "make_zero",
  "-c:a", "aac", "-b:a", "160k",
  "-map_metadata", "-1", "-map_chapters", "-1",
  "-y",
] as const;

// Probes once per process whether the NVIDIA hardware encoder answers on this
// machine, by encoding a single tiny black frame to /dev/null. A CPU-only machine
// spends that once, then every conversion goes straight to the x264 path.
let nvencProbe: Promise<boolean> | null = null;
function hasNvidiaNvenc() {
  nvencProbe ??= execFile(
    ffmpegPath!,
    ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=black:s=256x256", "-frames:v", "1", "-c:v", "h264_nvenc", "-f", "null", "-"],
    { timeout: 30_000, windowsHide: true, maxBuffer: 1024 * 1024 },
  ).then(() => true, () => false);
  return nvencProbe;
}

// Full-GPU path: NVDEC decodes, scale_cuda resizes, NVENC re-encodes — frames never
// transit through system memory. ~8x faster than x264 on 4K AV1 sources, which is
// the dominant case: software x264 on such files runs near or below real time and
// made conversions look endless.
function gpuFfmpegArgs(inputPath: string, outputPath: string) {
  return [
    "-hide_banner", "-loglevel", "error",
    "-hwaccel", "cuda", "-hwaccel_output_format", "cuda",
    "-i", inputPath,
    ...COMMON_ARGS,
    "-vf", `scale_cuda=w=${SCALE_WIDTH}:h=${SCALE_HEIGHT}:force_original_aspect_ratio=decrease:force_divisible_by=2:format=nv12`,
    "-c:v", "h264_nvenc", "-preset", "p4", "-tune", "hq", "-rc", "vbr", "-cq", "21", "-b:v", "0",
    outputPath,
  ];
}

// Software fallback for machines without usable NVENC, or sources NVDEC cannot
// decode: the 1080p fit alone cuts x264's workload by 4x compared to 4K output.
function cpuFfmpegArgs(inputPath: string, outputPath: string) {
  return [
    "-hide_banner", "-loglevel", "error",
    "-i", inputPath,
    ...COMMON_ARGS,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
    "-vf", SCALE_CPU,
    outputPath,
  ];
}

async function runFfmpeg(inputPath: string, outputPath: string) {
  const run = (args: string[]) => execFile(ffmpegPath!, args, { timeout: 10 * 60 * 1000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
  // The GPU run is attempted first when the probe succeeded. It can still fail on a
  // source NVDEC refuses (exotic codec/profile) or on a mid-run driver hiccup; the
  // CPU run then redoes the whole file, overwriting any partial output.
  if (await hasNvidiaNvenc()) {
    try {
      await run(gpuFfmpegArgs(inputPath, outputPath));
      return;
    } catch (error) {
      console.warn("Hardware-accelerated conversion failed, retrying in software", {
        reason: error instanceof Error ? error.message.slice(0, 300) : "unknown",
      });
    }
  }
  await run(cpuFfmpegArgs(inputPath, outputPath));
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
