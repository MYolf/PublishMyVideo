import { revokeSession } from "@/lib/auth";
import { sameOrigin, sessionCookie, jsonError } from "@/lib/http";


export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  try {
    await revokeSession(request);
    return Response.json({ ok: true }, { headers: { "set-cookie": sessionCookie("", 0), "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
