// Adresses complètes des pages, pour les moteurs de recherche et les liens partagés.

import { SITE_ORIGIN } from "@/constants/site";
import { defaultLocale, type Locale } from "@/i18n/locales";
import { getPathname } from "@/i18n/pathname";
import { routing } from "@/i18n/routing";

/** Une page du site, par son chemin interne et, le cas échéant, ses paramètres. */
export type Href = Parameters<typeof getPathname>[0]["href"];

/** L'adresse publique du site, sans barre finale. */
export function siteOrigin(): string {
  // Sans réglage (la CI construit sans aucune variable), le domaine officiel : une adresse de
  // référence doit toujours exister. Une valeur qui n'est pas une adresse fait échouer le build.
  return new URL(process.env.NEXT_PUBLIC_SITE_URL?.trim() || SITE_ORIGIN).origin;
}

/** Un fichier servi par le site. */
export const assetUrl = (path: `/${string}`): string => `${siteOrigin()}${path}`;

export const pageUrl = (locale: Locale, href: Href): string => `${siteOrigin()}${getPathname({ locale, href })}`;

/** Les versions d'une page dans chaque langue servie, et celle des autres langues (`x-default`). */
export function languageUrls(href: Href): Record<string, string> {
  return {
    ...Object.fromEntries(routing.locales.map((locale) => [locale, pageUrl(locale, href)])),
    "x-default": pageUrl(defaultLocale, href),
  };
}
