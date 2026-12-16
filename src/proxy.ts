import { NextResponse, type NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";

import { routing } from "@/i18n/routing";
import { destinationAfterAuth } from "@/lib/auth/destinations";
import { loginPath, matchGuestOnlyPage, matchPrivateArea } from "@/lib/auth/private-paths";
import { contentSecurityPolicy, noIndex } from "@/lib/security/headers";
import { refreshSession, type ProxySession } from "@/lib/supabase/proxy-session";

type PrivateMatch = ReturnType<typeof matchPrivateArea>;

// Routage des langues : détection, préfixe, URL localisées, cookie NEXT_LOCALE.
const handleI18n = createMiddleware(routing);

/** Vers où détourner la requête, ou `null` pour la laisser suivre son cours. */
function redirection(request: NextRequest, state: ProxySession["state"], match: PrivateMatch): string | null {
  const { pathname, search, searchParams } = request.nextUrl;
  if (match && state === "anonymous") return loginPath(match.locale, pathname + search);

  // Une personne connectée n'a rien à faire sur la connexion ni sur l'inscription. Les actions
  // serveur envoyées depuis ces pages (des POST) ne sont pas détournées.
  const guest = state === "authenticated" && request.method === "GET" ? matchGuestOnlyPage(pathname) : null;
  return guest ? destinationAfterAuth(searchParams.get("next"), guest.locale) : null;
}

/**
 * Renouvelle la session, renvoie les visiteurs hors des zones privées et les personnes connectées
 * hors de la connexion, et pose la CSP. C'est un premier filtre, jamais une autorisation : layouts, pages, routes et actions revérifient
 * l'identité et le rôle (voir CLAUDE.md, section 6).
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const match = matchPrivateArea(request.nextUrl.pathname);
  const csp = contentSecurityPolicy({ nonce: match ? btoa(crypto.randomUUID()) : null });
  // Next.js lit le nonce dans cet en-tête de requête, pour le poser sur les scripts qu'il écrit.
  if (match) request.headers.set("Content-Security-Policy", csp);

  // Avant next-intl, qui recopie les en-têtes de la requête, cookies renouvelés compris.
  const session = await refreshSession(request);

  const destination = redirection(request, session.state, match);
  const response = destination ? NextResponse.redirect(new URL(destination, request.url)) : handleI18n(request);

  session.apply(response);
  response.headers.set("Content-Security-Policy", csp);
  if (match) response.headers.set(noIndex.key, noIndex.value);
  return response;
}

export const config = {
  // Tout, sauf les routes d'API, les chemins internes et les fichiers (qui portent un point).
  matcher: "/((?!api(?:/|$)|_next|_vercel|.*\\..*).*)",
};
