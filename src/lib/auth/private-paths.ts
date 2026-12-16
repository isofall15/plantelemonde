// Correspondance entre les URL localisées et les zones privées. Utilisé par le proxy (pour
// rediriger tôt) et par les pages (pour construire la même redirection).

import type { Locale } from "@/i18n/locales";
import { routing } from "@/i18n/routing";
import { safeRedirectPath } from "@/lib/security/safe-redirect";
import { privateAreas, type PrivateArea } from "@/lib/security/route-policy";

const pathnames: Partial<Record<string, string | Partial<Record<Locale, string>>>> = routing.pathnames;

/** URL d'un chemin interne dans une langue : `("/planter", "en")` donne `/en/plant`. */
export function localizedPath(internal: string, locale: Locale): string {
  const declared = pathnames[internal];
  const path = typeof declared === "string" ? declared : (declared?.[locale] ?? internal);
  return `/${locale}${path === "/" ? "" : path}`;
}

/** Zone privée visée par une URL, avec sa langue, ou `null` si l'URL est publique. */
export function matchPrivateArea(pathname: string): { area: PrivateArea; locale: Locale } | null {
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    // Encodage cassé : on compare le chemin brut.
  }
  path = path.toLowerCase().replace(/\/{2,}/g, "/");

  for (const locale of routing.locales) {
    for (const area of Object.keys(privateAreas) as PrivateArea[]) {
      // L'URL traduite, et le nom interne que next-intl redirigera vers elle.
      const prefixes = [localizedPath(area, locale), `/${locale}${area}`];
      if (prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) {
        return { area, locale };
      }
    }
  }
  return null;
}

// Pages qui n'ont de sens que pour un visiteur.
const guestOnlyPages = ["/connexion", "/inscription"] as const;

/** Langue de la page de connexion ou d'inscription visée, ou `null` pour toute autre URL. */
export function matchGuestOnlyPage(pathname: string): { locale: Locale } | null {
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    // Encodage cassé : on compare le chemin brut.
  }
  path = path.toLowerCase().replace(/\/{2,}/g, "/").replace(/\/+$/, "");

  for (const locale of routing.locales) {
    for (const page of guestOnlyPages) {
      if (path === localizedPath(page, locale) || path === `/${locale}${page}`) return { locale };
    }
  }
  return null;
}

/** Page de connexion dans la langue voulue, avec la destination de retour si elle est sûre. */
export function loginPath(locale: Locale, next: string): string {
  const login = localizedPath("/connexion", locale);
  const destination = safeRedirectPath(next, "");
  return destination ? `${login}?next=${encodeURIComponent(destination)}` : login;
}
