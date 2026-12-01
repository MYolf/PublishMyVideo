import { getUser } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { freshTikTokToken, queryCreatorInfo } from "@/lib/tiktok";


export async function GET(request: Request) {
  try {
    const user = await getUser(request);
    if (!user) return Response.json({ error: "AUTHENTICATION_REQUIRED" }, { status: 401 });
    const { token, scopes } = await freshTikTokToken(user.id);
    if (!scopes.includes("video.publish")) return Response.json({ error: "PUBLISH_SCOPE_REQUIRED" }, { status: 403 });
    const creator = await queryCreatorInfo(token);
    const clientAudited = process.env.TIKTOK_CLIENT_AUDITED === "true";
    return Response.json({ ...creator, clientAudited, clientDomainVerified: process.env.TIKTOK_CLIENT_DOMAIN_VERIFIED === "true", privacy_level_options: clientAudited ? creator.privacy_level_options : creator.privacy_level_options.filter(option => option === "SELF_ONLY") }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
