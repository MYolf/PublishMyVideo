import { getUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError } from "@/lib/http";

// Lets the client follow an upload through validation and optional H.264 conversion
// ('uploading' -> 'transcoding' -> 'ready' or 'deleted').
export async function GET(request: Request, context: RouteContext<"/api/uploads/[id]">) {
  try {
    const user = await getUser(request);
    if (!user) return Response.json({ error: "AUTHENTICATION_REQUIRED" }, { status: 401 });
    const { id } = await context.params;
    const [row] = await getDb()<{ status: string }[]>`
      SELECT status FROM media_upload WHERE id = ${id} AND user_id = ${user.id} LIMIT 1`;
    if (!row) return Response.json({ error: "UPLOAD_NOT_FOUND" }, { status: 404 });
    return Response.json({ status: row.status }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
