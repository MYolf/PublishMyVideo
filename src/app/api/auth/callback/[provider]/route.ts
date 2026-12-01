import { finishOAuth } from "@/lib/oauth";
import { jsonError } from "@/lib/http";


export async function GET(request: Request, context: RouteContext<"/api/auth/callback/[provider]">) {
  try {
    const { provider } = await context.params;
    if (provider !== "google" && provider !== "tiktok") return Response.json({ error: "UNKNOWN_PROVIDER" }, { status: 404 });
    return await finishOAuth(request, provider);
  } catch (error) { return jsonError(error); }
}
