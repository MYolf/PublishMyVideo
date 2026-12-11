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

// Derrière un reverse proxy (Caddy sur le VPS), request.url est construit depuis le
// hostname d'écoute local (127.0.0.1 → localhost) et non depuis le Host public :
// comparer l'Origin du navigateur à request.url seul rejette donc toutes les mutations.
// L'origine de référence est APP_URL (la même que celle des callbacks OAuth), avec le
// fallback request.url pour le développement local où APP_URL pointe vers la prod.
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    if (new URL(origin).origin === new URL(request.url).origin) return true;
    const appUrl = process.env.APP_URL;
    if (!appUrl) return false;
    return new URL(origin).origin === new URL(appUrl).origin;
  } catch { return false; }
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
  return `pmv_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}
