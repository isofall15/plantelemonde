// Range une page vue : quelle page, d'où, depuis quel genre d'appareil. Rien de ce qui est reçu
// n'est gardé tel quel : seuls les noms de ces listes partent en base.

import { countedPages, UNKNOWN_COUNTRY, type CountedPage, type VisitDevice, type VisitSource } from "@/constants/visits";
import { allLocales } from "@/i18n/locales";
import { routing } from "@/i18n/routing";

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Les adresses publiques de chaque page comptée, dans chaque langue. */
const patterns: { pattern: RegExp; page: CountedPage }[] = Object.entries(countedPages).flatMap(([route, page]) => {
  const localized = routing.pathnames[route as keyof typeof countedPages];
  return allLocales.map((locale) => {
    const path = typeof localized === "string" ? localized : ((localized as Partial<Record<string, string>>)[locale] ?? route);
    const source = escape(path === "/" ? "" : path).replace(/\\\[[^\]]+\\\]/g, "[^/]+");
    return { pattern: new RegExp(`^/${locale}${source}/?$`), page };
  });
});

/** La page comptée qui répond à cette adresse, ou `null` (page privée, inconnue ou non comptée). */
export function countedPageOf(pathname: string): CountedPage | null {
  return patterns.find(({ pattern }) => pattern.test(pathname))?.page ?? null;
}

const sources: [VisitSource, RegExp][] = [
  ["google", /(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$|^com\.google\.android\./],
  ["bing", /(^|\.)bing\.com$/],
  ["search", /(^|\.)(duckduckgo\.com|yahoo\.com|ecosia\.org|qwant\.com|yandex\.[a-z]{2,3})$/],
  ["facebook", /(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/],
  ["instagram", /(^|\.)instagram\.com$/],
  ["whatsapp", /(^|\.)(whatsapp\.com|wa\.me|wl\.co)$/],
  ["youtube", /(^|\.)(youtube\.com|youtu\.be)$/],
  ["tiktok", /(^|\.)tiktok\.com$/],
  ["x", /(^|\.)(twitter\.com|x\.com|t\.co)$/],
  ["linkedin", /(^|\.)(linkedin\.com|lnkd\.in)$/],
];

/** `from` : le nom d'hôte de la page précédente, vide s'il n'y en a pas. */
export function sourceOf(from: string, ownHost: string): VisitSource {
  const host = from.toLowerCase();
  if (!host || host === ownHost.toLowerCase()) return "direct";
  return sources.find(([, pattern]) => pattern.test(host))?.[0] ?? "other";
}

/** Les robots qui exécutent les scripts, dont la surveillance quotidienne du site. */
export const isRobot = (userAgent: string) => !userAgent || /bot|crawl|spider|slurp|headless|lighthouse|preview/i.test(userAgent);

export const deviceOf = (userAgent: string): VisitDevice =>
  /mobi|android|iphone|ipad|ipod/i.test(userAgent) ? "phone" : "computer";

/**
 * Pays annoncé par Vercel. Ailleurs, l'en-tête serait choisi par le navigateur : il est ignoré,
 * comme l'adresse (src/lib/security/ip.ts).
 */
export function countryOf(headers: Headers): string {
  const code = process.env.VERCEL === "1" ? headers.get("x-vercel-ip-country") : null;
  return code && /^[A-Z]{2}$/.test(code) ? code : UNKNOWN_COUNTRY;
}
