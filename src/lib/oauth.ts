import { getDb } from "@/lib/db";
import { cookieValue } from "@/lib/http";
import { createSession, getUser } from "@/lib/auth";
import { safeEqual, seal, signValue, verifySignature } from "@/lib/security";

const STATE_COOKIE = "plantok_oauth";
const MAX_STATE_AGE_SECONDS = 10 * 60;
type Provider = "google" | "tiktok";
type Intent = "login" | "connect";
type PendingState = { state: string; provider: Provider; intent: Intent; userId?: string; createdAt: number };
type TokenResponse = { access_token?: string; refresh_token?: string; expires_in?: number; refresh_expires_in?: number; scope?: string; error?: string; error_description?: string; data?: TokenResponse };
type Profile = { id: string; email: string | null; emailVerified: boolean; name: string; avatar: string | null; scope?: string };

function cookie(value: string, age: number) {
  return `${STATE_COOKIE}=${encodeURIComponent(value)}; Path=/api/auth; HttpOnly; SameSite=Lax; Max-Age=${age}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}
function clearCookie() { return `${STATE_COOKIE}=; Path=/api/auth; HttpOnly; SameSite=Lax; Max-Age=0${process.env.NODE_ENV === "production" ? "; Secure" : ""}`; }
function redirectResponse(url: URL, status: 302 | 303, cookies: string[]) {
  const headers = new Headers({ Location: url.toString() });
  for (const value of cookies) headers.append("Set-Cookie", value);
  return new Response(null, { status, headers });
}
function appUrl(path: string) { return new URL(path, process.env.APP_URL || "http://localhost:3000"); }
function stateCookiePayload(payload: PendingState) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${signValue(body)}`;
}
function parseStateCookie(value: string | null): PendingState | null {
  if (!value) return null;
  const dot = value.lastIndexOf(".");
  if (dot < 1) return null;
  const body = value.slice(0, dot);
  if (!verifySignature(body, value.slice(dot + 1))) return null;
  try {
    const pending = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as PendingState;
    if (Date.now() - pending.createdAt > MAX_STATE_AGE_SECONDS * 1000) return null;
    return pending;
  } catch { return null; }
}
function required(name: string) {
  const value = process.env[name];
  if (!value || value.includes("REPLACE_WITH")) throw new Error(`${name}_NOT_CONFIGURED`);
  return value;
}
function client(provider: Provider) {
  return provider === "google"
    ? { id: required("GOOGLE_CLIENT_ID"), secret: required("GOOGLE_CLIENT_SECRET") }
    : { id: required("TIKTOK_CLIENT_KEY"), secret: required("TIKTOK_CLIENT_SECRET") };
}
function redirectUri(provider: Provider) { return appUrl(`/api/auth/callback/${provider}`).toString(); }
function authBase(provider: Provider) {
  return provider === "google" ? "https://accounts.google.com/o/oauth2/v2/auth" : "https://www.tiktok.com/v2/auth/authorize/";
}

export async function beginOAuth(request: Request, provider: Provider, intent: Intent) {
  if (provider === "google" && intent === "connect") return Response.json({ error: "INVALID_AUTH_FLOW" }, { status: 400 });
  if (provider === "tiktok" && new URL(process.env.APP_URL || new URL(request.url).origin).protocol !== "https:") throw new Error("TIKTOK_APP_URL_HTTPS_REQUIRED");
  const user = intent === "connect" ? await getUser(request) : null;
  if (intent === "connect" && !user) return Response.json({ error: "AUTHENTICATION_REQUIRED" }, { status: 401 });
  const credentials = client(provider);
  const state = crypto.randomUUID() + crypto.randomUUID();
  const payload: PendingState = { state, provider, intent, userId: user?.id, createdAt: Date.now() };
  const url = new URL(authBase(provider));
  url.searchParams.set("client_id", credentials.id);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", redirectUri(provider));
  url.searchParams.set("state", state);
  if (provider === "google") {
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("access_type", "online");
    url.searchParams.set("prompt", "select_account");
  } else {
    url.searchParams.set("client_key", credentials.id);
    url.searchParams.delete("client_id");
    const scopes = intent === "connect" ? process.env.TIKTOK_PUBLISH_SCOPES || "user.info.basic,video.publish" : process.env.TIKTOK_LOGIN_SCOPES || "user.info.basic";
    url.searchParams.set("scope", scopes);
    url.searchParams.set("disable_auto_auth", "1");
  }
  return redirectResponse(url, 302, [cookie(stateCookiePayload(payload), MAX_STATE_AGE_SECONDS)]);
}

async function exchange(provider: Provider, code: string): Promise<TokenResponse> {
  const credentials = client(provider);
  const body = new URLSearchParams(provider === "google" ? {
    client_id: credentials.id,
    client_secret: credentials.secret,
    code,
    grant_type: "authorization_code",
    redirect_uri: redirectUri(provider),
  } : {
    client_key: credentials.id,
    client_secret: credentials.secret,
    code,
    grant_type: "authorization_code",
    redirect_uri: redirectUri(provider),
  });
  const response = await fetch(provider === "google" ? "https://oauth2.googleapis.com/token" : "https://open.tiktokapis.com/v2/oauth/token/", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body, signal: AbortSignal.timeout(15_000), cache: "no-store",
  });
  const value = await response.json() as TokenResponse;
  const data = value.data || value;
  if (!response.ok || value.error || !data.access_token) throw new Error("OAUTH_TOKEN_EXCHANGE_FAILED");
  return data;
}

async function profile(provider: Provider, token: TokenResponse): Promise<Profile> {
  if (!token.access_token) throw new Error("OAUTH_TOKEN_MISSING");
  if (provider === "google") {
    const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${token.access_token}` }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error("OAUTH_PROFILE_FAILED");
    const data = await response.json() as { sub?: string; email?: string; email_verified?: boolean; name?: string; picture?: string };
    if (!data.sub || !data.email) throw new Error("OAUTH_PROFILE_INCOMPLETE");
    return { id: data.sub, email: data.email.toLowerCase(), emailVerified: data.email_verified === true, name: data.name || data.email, avatar: data.picture || null };
  }
  const response = await fetch("https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url", { headers: { authorization: `Bearer ${token.access_token}` }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
  const body = await response.json() as { data?: { user?: { open_id?: string; display_name?: string; avatar_url?: string } }; error?: { code?: string } };
  const data = body.data?.user;
  if (!response.ok || body.error?.code !== "ok" || !data?.open_id) throw new Error("OAUTH_PROFILE_FAILED");
  return { id: data.open_id, email: null, emailVerified: false, name: data.display_name || "TikTok creator", avatar: data.avatar_url || null, scope: token.scope || "" };
}

async function saveIdentity(profileData: Profile, provider: Provider) {
  const db = getDb();
  return db.begin(async tx => {
    const [existing] = await tx<{ user_id: string }[]>`SELECT user_id FROM auth_identity WHERE provider = ${provider} AND provider_user_id = ${profileData.id} LIMIT 1`;
    let userId = existing?.user_id;
    if (!userId && provider === "google" && profileData.email && profileData.emailVerified) {
      const [emailMatch] = await tx<{ id: string }[]>`SELECT id FROM app_user WHERE lower(email) = ${profileData.email} AND deleted_at IS NULL LIMIT 1`;
      userId = emailMatch?.id;
    }
    if (!userId) {
      const [created] = await tx<{ id: string }[]>`INSERT INTO app_user (email, display_name, avatar_url) VALUES (${profileData.email}, ${profileData.name}, ${profileData.avatar}) RETURNING id`;
      userId = created.id;
    } else {
      await tx`UPDATE app_user SET email = COALESCE(email, ${profileData.email}), display_name = ${profileData.name}, avatar_url = ${profileData.avatar}, updated_at = now() WHERE id = ${userId}`;
    }
    await tx`INSERT INTO auth_identity (user_id, provider, provider_user_id, email) VALUES (${userId}, ${provider}, ${profileData.id}, ${profileData.email}) ON CONFLICT (provider, provider_user_id) DO NOTHING`;
    return userId;
  });
}

async function saveTikTokAccount(userId: string, user: Profile, token: TokenResponse) {
  const db = getDb();
  const scopes = (user.scope || token.scope || "").split(/[ ,]+/).filter(Boolean);
  if (!token.refresh_token || !token.expires_in) throw new Error("TIKTOK_REFRESH_TOKEN_MISSING");
  const refreshExpiresAt = token.refresh_expires_in ? new Date(Date.now() + token.refresh_expires_in * 1000) : null;
  await db`
    INSERT INTO tiktok_account (user_id, open_id, username, display_name, avatar_url, scopes, access_token_ciphertext, refresh_token_ciphertext, access_token_expires_at, refresh_token_expires_at, connected_at, revoked_at)
    VALUES (${userId}, ${user.id}, ${null}, ${user.name}, ${user.avatar}, ${scopes}, ${seal(token.access_token!)}, ${seal(token.refresh_token)}, now() + (${token.expires_in} * interval '1 second'), ${refreshExpiresAt}, now(), null)
    ON CONFLICT (user_id, open_id) DO UPDATE SET
      username = EXCLUDED.username, display_name = EXCLUDED.display_name, avatar_url = EXCLUDED.avatar_url, scopes = EXCLUDED.scopes,
      access_token_ciphertext = EXCLUDED.access_token_ciphertext, refresh_token_ciphertext = EXCLUDED.refresh_token_ciphertext,
      access_token_expires_at = EXCLUDED.access_token_expires_at, refresh_token_expires_at = EXCLUDED.refresh_token_expires_at,
      connected_at = now(), revoked_at = null`;
}

function failureRedirect(request: Request, reason: string, responseHeaders?: Headers) {
  const url = new URL("/", process.env.APP_URL || new URL(request.url).origin);
  url.searchParams.set("auth", "error");
  url.searchParams.set("reason", reason);
  const headers = new Headers(responseHeaders);
  headers.set("Location", url.toString());
  headers.append("Set-Cookie", clearCookie());
  return new Response(null, { status: 303, headers });
}

export async function finishOAuth(request: Request, provider: Provider) {
  const params = new URL(request.url).searchParams;
  const pending = parseStateCookie(cookieValue(request, STATE_COOKIE));
  const state = params.get("state");
  const code = params.get("code");
  if (!pending || pending.provider !== provider || !state || !safeEqual(pending.state, state)) return failureRedirect(request, "state");
  if (params.get("error") || !code) return failureRedirect(request, "denied");
  try {
    const tokens = await exchange(provider, code);
    if (provider === "tiktok" && !tokens.scope) tokens.scope = params.get("scopes") || "";
    const who = await profile(provider, tokens);
    if (pending.intent === "connect") {
      const existingUser = await getUser(request);
      if (provider !== "tiktok" || !pending.userId || existingUser?.id !== pending.userId) return failureRedirect(request, "session_changed");
      if (!(tokens.scope || "").split(/[ ,]+/).includes("video.publish")) return failureRedirect(request, "publish_scope_missing");
      await saveTikTokAccount(pending.userId, who, tokens);
      return redirectResponse(new URL("/?account=connected", process.env.APP_URL || new URL(request.url).origin), 303, [clearCookie()]);
    }
    const userId = await saveIdentity(who, provider);
    const session = await createSession(userId);
    return redirectResponse(new URL("/", process.env.APP_URL || new URL(request.url).origin), 303, [
      clearCookie(),
      `plantok_session=${encodeURIComponent(session.token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${session.ttl}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`,
    ]);
  } catch (error) {
    console.error("OAuth callback failed", { provider, reason: error instanceof Error ? error.message : "unknown" });
    return failureRedirect(request, "callback");
  }
}
