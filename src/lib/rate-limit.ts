import { getDb } from "@/lib/db";

export async function rateLimit(key: string, maximum: number, windowSeconds: number) {
  const db = getDb();
  const [bucket] = await db<{ request_count: number; window_started_at: Date }[]>`
    INSERT INTO rate_limit_bucket (bucket_key, window_started_at, request_count) VALUES (${key}, now(), 1)
    ON CONFLICT (bucket_key) DO UPDATE SET
      window_started_at = CASE WHEN rate_limit_bucket.window_started_at <= now() - (${windowSeconds} * interval '1 second') THEN now() ELSE rate_limit_bucket.window_started_at END,
      request_count = CASE WHEN rate_limit_bucket.window_started_at <= now() - (${windowSeconds} * interval '1 second') THEN 1 ELSE rate_limit_bucket.request_count + 1 END
    RETURNING request_count, window_started_at`;
  return { allowed: bucket.request_count <= maximum, retryAfter: Math.max(1, Math.ceil(windowSeconds - (Date.now() - new Date(bucket.window_started_at).getTime()) / 1000)) };
}

export function rateKey(request: Request, scope: string) {
  const ip = (request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "unknown").split(",")[0].trim();
  return `${scope}:${ip.slice(0, 100)}`;
}
