import { NextResponse, type NextRequest } from "next/server";

import { defaultLocale } from "@/i18n/locales";

// Redirection provisoire de la racine vers la langue par défaut.
// Le Prompt 03 la remplace par le routage de next-intl.
// Ce proxy ne fait aucun contrôle d'accès (voir CLAUDE.md, section 6).
export function proxy(request: NextRequest) {
  return NextResponse.redirect(new URL(`/${defaultLocale}`, request.url));
}

export const config = {
  matcher: "/",
};
