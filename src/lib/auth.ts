import { getDb } from "@/lib/db";
import { cookieValue } from "@/lib/http";
import { hashSession, newOpaqueToken } from "@/lib/security";

export type AppUser = { id: string; email: string | null; display_name: string; avatar_url: string | null };

export async function getUser(request: Request): Promise<AppUser | null> {
  const token = cookieValue(request, "plantok_session");
  if (!token) return null;
  const db = getDb();
  const [row] = await db<AppUser[]>`
    SELECT u.id, u.email, u.display_name, u.avatar_url
    FROM app_session s JOIN app_user u ON u.id = s.user_id
    WHERE s.token_hash = ${hashSession(token)} AND s.expires_at > now() AND u.deleted_at IS NULL
    LIMIT 1`;
  return row || null;
}

export async function createSession(userId: string) {
  const db = getDb();
  const token = newOpaqueToken();
  const ttl = 60 * 60 * 24 * 30;
  await db`INSERT INTO app_session (token_hash, user_id, expires_at) VALUES (${hashSession(token)}, ${userId}, now() + (${ttl} * interval '1 second'))`;
  return { token, ttl };
}

export async function revokeSession(request: Request) {
  const token = cookieValue(request, "plantok_session");
  if (token) await getDb()`DELETE FROM app_session WHERE token_hash = ${hashSession(token)}`;
}
