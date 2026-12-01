import { beginOAuth } from "@/lib/oauth";
import { jsonError } from "@/lib/http";
import { rateKey, rateLimit } from "@/lib/rate-limit";


export async function GET(request: Request, context: RouteContext<"/api/auth/start/[provider]">) {
  try {
    const limit = await rateLimit(rateKey(request, "oauth-start"), 20, 60);
    if (!limit.allowed) return Response.json({ error: "RATE_LIMITED" }, { status: 429, headers: { "retry-after": String(limit.retryAfter) } });
    const { provider } = await context.params;
    if (provider !== "google" && provider !== "tiktok") return Response.json({ error: "UNKNOWN_PROVIDER" }, { status: 404 });
    const intent = new URL(request.url).searchParams.get("intent") === "connect" ? "connect" : "login";
    return await beginOAuth(request, provider, intent);
  } catch (error) {
    if (error instanceof Error && error.message === "TIKTOK_APP_URL_HTTPS_REQUIRED") {
      const base = process.env.APP_URL || new URL(request.url).origin;
      return Response.redirect(new URL("/?setup=TIKTOK_HTTPS_REQUIRED", base), 303);
    }
    if (error instanceof Error && (error.message.endsWith("_NOT_CONFIGURED") || error.message.startsWith("TOKEN_ENCRYPTION_KEY"))) {
      const base = process.env.APP_URL || new URL(request.url).origin;
      return Response.redirect(new URL(`/?setup=${encodeURIComponent(error.message)}`, base), 303);
    }
    return jsonError(error);
  }
}
