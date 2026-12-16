import { NextResponse, type NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";

import { routing } from "@/i18n/routing";
import { loginPath, matchPrivateArea } from "@/lib/auth/private-paths";
import { contentSecurityPolicy, noIndex } from "@/lib/security/headers";
import { refreshSession } from "@/lib/supabase/proxy-session";

// Routage des langues : détection, préfixe, URL localisées, cookie NEXT_LOCALE.
const handleI18n = createMiddleware(routing);

/**
 * Renouvelle la session, renvoie les visiteurs hors des zones privées et pose la CSP. C'est un
 * premier filtre, jamais une autorisation : layouts, pages, routes et actions revérifient
 * l'identité et le rôle (voir CLAUDE.md, section 6).
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const match = matchPrivateArea(request.nextUrl.pathname);
  const csp = contentSecurityPolicy({ nonce: match ? btoa(crypto.randomUUID()) : null });
  // Next.js lit le nonce dans cet en-tête de requête, pour le poser sur les scripts qu'il écrit.
  if (match) request.headers.set("Content-Security-Policy", csp);

  // Avant next-intl, qui recopie les en-têtes de la requête, cookies renouvelés compris.
  const session = await refreshSession(request);

  const { pathname, search } = request.nextUrl;
  const response =
    match && session.state === "anonymous"
      ? NextResponse.redirect(new URL(loginPath(match.locale, pathname + search), request.url))
      : handleI18n(request);

  session.apply(response);
  response.headers.set("Content-Security-Policy", csp);
  if (match) response.headers.set(noIndex.key, noIndex.value);
  return response;
}

export const config = {
  // Tout, sauf les routes d'API, les chemins internes et les fichiers (qui portent un point).
  matcher: "/((?!api(?:/|$)|_next|_vercel|.*\\..*).*)",
};
