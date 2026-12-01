import { unstable_rethrow } from "next/navigation";

export function jsonError(error: unknown) {
  unstable_rethrow(error);
  const code = error instanceof Error ? error.message : "INTERNAL_ERROR";
  if (code.endsWith("_NOT_CONFIGURED") || code.startsWith("TOKEN_ENCRYPTION_KEY")) {
    return Response.json({ error: "SERVICE_NOT_CONFIGURED", message: "Le service n’est pas encore configuré. Consultez le guide de mise en route." }, { status: 503 });
  }
  console.error("Request failed", { code });
  return Response.json({ error: "INTERNAL_ERROR", message: "Une erreur est survenue. Réessayez dans quelques instants." }, { status: 500 });
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

export function cookieValue(request: Request, name: string) {
  const cookie = request.headers.get("cookie") || "";
  for (const part of cookie.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return decodeURIComponent(value.join("="));
  }
  return null;
}

export function sessionCookie(token: string, maxAge: number) {
  return `plantok_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}
