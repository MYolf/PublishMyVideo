import { getDb } from "@/lib/db";
import { seal, unseal } from "@/lib/security";

export type CreatorInfo = {
  creator_avatar_url: string;
  creator_username: string;
  creator_nickname: string;
  privacy_level_options: string[];
  comment_disabled: boolean;
  duet_disabled: boolean;
  stitch_disabled: boolean;
  max_video_post_duration_sec: number;
  creator_can_post?: boolean;
};
type TokenRow = { id: string; scopes: string[]; access_token_ciphertext: string; refresh_token_ciphertext: string; access_token_expires_at: Date | string };

export async function freshTikTokToken(userId: string, accountId?: string) {
  const db = getDb();
  const [account] = await db<TokenRow[]>`
    SELECT id, scopes, access_token_ciphertext, refresh_token_ciphertext, access_token_expires_at
    FROM tiktok_account WHERE user_id = ${userId} AND revoked_at IS NULL ${accountId ? db`AND id = ${accountId}` : db``}
    ORDER BY connected_at DESC LIMIT 1`;
  if (!account) throw new Error("TIKTOK_ACCOUNT_NOT_CONNECTED");
  let token = unseal(account.access_token_ciphertext);
  if (new Date(account.access_token_expires_at).getTime() < Date.now() + 60_000) {
    const clientKey = process.env.TIKTOK_CLIENT_KEY;
    const clientSecret = process.env.TIKTOK_CLIENT_SECRET;
    if (!clientKey || !clientSecret) throw new Error("TIKTOK_CLIENT_NOT_CONFIGURED");
    const body = new URLSearchParams({ client_key: clientKey, client_secret: clientSecret, grant_type: "refresh_token", refresh_token: unseal(account.refresh_token_ciphertext) });
    const response = await fetch("https://open.tiktokapis.com/v2/oauth/token/", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body, cache: "no-store", signal: AbortSignal.timeout(15_000) });
    const payload = await response.json() as { access_token?: string; refresh_token?: string; expires_in?: number; refresh_expires_in?: number; error?: string; data?: { access_token?: string; refresh_token?: string; expires_in?: number; refresh_expires_in?: number } };
    const data = payload.data || payload;
    if (!response.ok || !data.access_token || !data.refresh_token || !data.expires_in) {
      await db`UPDATE tiktok_account SET revoked_at = now() WHERE id = ${account.id}`;
      throw new Error("TIKTOK_REAUTHORIZATION_REQUIRED");
    }
    token = data.access_token;
    await db`UPDATE tiktok_account SET access_token_ciphertext = ${seal(data.access_token)}, refresh_token_ciphertext = ${seal(data.refresh_token)}, access_token_expires_at = now() + (${data.expires_in} * interval '1 second'), refresh_token_expires_at = CASE WHEN ${data.refresh_expires_in || null}::integer IS NULL THEN refresh_token_expires_at ELSE now() + (${data.refresh_expires_in || null} * interval '1 second') END WHERE id = ${account.id}`;
  }
  return { token, accountId: account.id, scopes: account.scopes };
}

export async function queryCreatorInfo(accessToken: string): Promise<CreatorInfo> {
  const response = await fetch("https://open.tiktokapis.com/v2/post/publish/creator_info/query/", {
    method: "POST", headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json; charset=UTF-8" }, body: "{}", cache: "no-store", signal: AbortSignal.timeout(15_000),
  });
  const payload = await response.json() as { data?: CreatorInfo; error?: { code?: string } };
  if (!response.ok || payload.error?.code !== "ok" || !payload.data) throw new Error(`TIKTOK_CREATOR_INFO_FAILED:${payload.error?.code || response.status}`);
  return payload.data;
}

export type PublishStatus = {
  status?: string;
  fail_reason?: string;
  // Raw digit strings: TikTok post ids are int64 values that exceed JavaScript's
  // safe integer range, so they are extracted from the response text, not JSON.parse.
  publicaly_available_post_id?: string[];
};

export async function queryPublishStatus(accessToken: string, publishId: string): Promise<PublishStatus> {
  const response = await fetch("https://open.tiktokapis.com/v2/post/publish/status/fetch/", {
    method: "POST", headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json; charset=UTF-8" }, body: JSON.stringify({ publish_id: publishId }), cache: "no-store", signal: AbortSignal.timeout(15_000),
  });
  const raw = await response.text();
  let payload: { data?: PublishStatus; error?: { code?: string } };
  try { payload = JSON.parse(raw); } catch { payload = {}; }
  if (!response.ok || payload.error?.code !== "ok" || !payload.data) throw new Error("TIKTOK_STATUS_CHECK_FAILED");
  const postIds = [...raw.matchAll(/"publicaly_available_post_id"\s*:\s*\[([^\]]*)\]/g)]
    .flatMap(match => [...match[1].matchAll(/(\d+)/g)].map(hit => hit[1]));
  return { ...payload.data, publicaly_available_post_id: postIds };
}
