import createMiddleware from "next-intl/middleware";

import { routing } from "@/i18n/routing";

// Routage des langues seulement : détection, préfixe, URL localisées, cookie NEXT_LOCALE.
// Ce proxy ne fait aucun contrôle d'accès (voir CLAUDE.md, section 6).
export const proxy = createMiddleware(routing);

export const config = {
  // Tout, sauf les routes d'API, les chemins internes et les fichiers (qui portent un point).
  matcher: "/((?!api(?:/|$)|_next|_vercel|.*\\..*).*)",
};
