import { getUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError } from "@/lib/http";


export async function GET(request: Request) {
  try {
    const user = await getUser(request);
    if (!user) return Response.json({ user: null, tiktokAccount: null }, { headers: { "cache-control": "no-store" } });
    const [account] = await getDb()<{ id: string; display_name: string | null; username: string | null; scopes: string[] }[]>`
      SELECT id, display_name, username, scopes FROM tiktok_account WHERE user_id = ${user.id} AND revoked_at IS NULL ORDER BY connected_at DESC LIMIT 1`;
    return Response.json({ user, tiktokAccount: account ? { id: account.id, displayName: account.display_name, username: account.username, canPublish: account.scopes.includes("video.publish") } : null }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
