// Ce que le Service Worker a le droit de garder. La règle est le refus : n'est mis en cache que ce
// qui figure ici. Ni authentification, ni API privée, ni espace personnel, ni administration, ni
// profil d'une personne, ni adresse signée.

import { PARTNER_LOGO_BUCKET, PUBLIC_BUCKET } from "@/constants/storage";
import type { Locale } from "@/i18n/locales";
import { routing } from "@/i18n/routing";
import { localizedPath, matchPrivateArea } from "@/lib/auth/private-paths";

export type CacheKind =
  /** Fichiers du site, nommés d'après leur contenu : gardés tels quels. */
  | "static"
  /** Page publique : servie du cache, puis rafraîchie. */
  | "page"
  /** « Planter un arbre » : jamais gardée ; sans réseau, sa version publique la remplace. */
  | "wizard"
  /** Toute autre page : jamais gardée ; sans réseau, la page « hors ligne » s'affiche. */
  | "uncached-page"
  /** Chiffres, galerie et carte : servis du cache, puis rafraîchis. */
  | "api"
  /** Listes des pays et des types d'arbres. */
  | "reference"
  | "photo"
  | "tile"
  /** Le Service Worker n'y touche pas. */
  | "network";

export type CacheRequest = {
  url: URL;
  method: string;
  /** Une page demandée par le navigateur (et non une requête d'un script). */
  navigation: boolean;
  headers: Headers;
};

export type CachePolicyConfig = {
  /** Origine du site. */
  origin: string;
  supabaseOrigin: string | null;
};

/** Pages publiques qui peuvent être gardées. `[page]` est un numéro. */
const PUBLIC_PAGES = [
  "/",
  "/carte",
  "/galerie",
  "/galerie/page/[page]",
  "/statistiques",
  "/statistiques/pays/[page]",
  "/a-propos",
  "/partenaires",
  "/contact",
  "/sponsoring",
  "/marketplace",
  "/boutique",
  "/mentions-legales",
  "/politique-de-confidentialite",
] as const;

const referenceApis = new Set(["/api/references/tree-types", "/api/references/countries"]);
const publicApis = /^\/api\/(?:statistics\/summary|gallery|map\/cities|map\/plantations(?:\/[0-9a-f-]{36})?)$/;
const staticPaths = /^\/(?:_next\/static|icons|logos|images|fonts)\//;
const tileHost = /(?:^|\.)tile\.openstreetmap\.org$/;

const trim = (path: string) => (path.length > 1 ? path.replace(/\/+$/, "") : path);

/** La langue d'une adresse, d'après son préfixe. */
export function localeOf(pathname: string): Locale {
  const prefix = pathname.split("/")[1];
  return routing.locales.find((locale) => locale === prefix) ?? routing.defaultLocale;
}

function publicPagePatterns(): RegExp[] {
  return routing.locales.flatMap((locale) =>
    PUBLIC_PAGES.map((page) => new RegExp(`^${localizedPath(page, locale).replace("[page]", "\\d+")}$`)),
  );
}

let patterns: RegExp[] | null = null;

function pageKind(pathname: string): CacheKind {
  const path = trim(pathname);
  const area = matchPrivateArea(path);
  if (area) return area.area === "/planter" ? "wizard" : "uncached-page";
  patterns ??= publicPagePatterns();
  return patterns.some((pattern) => pattern.test(path)) ? "page" : "uncached-page";
}

export function cacheKind({ url, method, navigation, headers }: CacheRequest, config: CachePolicyConfig): CacheKind {
  if (method !== "GET" || headers.has("authorization")) return "network";

  if (url.origin !== config.origin) {
    if (tileHost.test(url.hostname) && url.protocol === "https:") return "tile";
    // Du projet Supabase, seules les images publiques des arbres et des partenaires : ni
    // authentification, ni données, ni adresse signée, ni photo de profil.
    const publicFile = [PUBLIC_BUCKET, PARTNER_LOGO_BUCKET].some((bucket) =>
      url.pathname.startsWith(`/storage/v1/object/public/${bucket}/`),
    );
    return url.origin === config.supabaseOrigin && publicFile ? "photo" : "network";
  }

  if (staticPaths.test(url.pathname)) return "static";
  if (url.pathname.startsWith("/api/")) {
    if (referenceApis.has(url.pathname)) return "reference";
    return publicApis.test(url.pathname) ? "api" : "network";
  }
  // Les données de navigation interne (RSC) ne sont pas des pages : sans réseau, Next.js
  // redemande la page entière, et c'est elle que le cache sait rendre.
  return navigation ? pageKind(url.pathname) : "network";
}

/**
 * Ce qui peut être mis en cache d'avance, à la demande d'une page : les mêmes règles que pour une
 * visite, et seulement sur ce site.
 */
export function warmKind(url: URL, config: CachePolicyConfig): "static" | "page" | "api" | "reference" | null {
  if (url.origin !== config.origin) return null;
  const navigation = !url.pathname.startsWith("/api/") && !url.pathname.startsWith("/_next/");
  const kind = cacheKind({ url, method: "GET", navigation, headers: new Headers() }, config);
  return kind === "static" || kind === "page" || kind === "api" || kind === "reference" ? kind : null;
}

/** La page « hors ligne », avec l'adresse demandée pour y revenir. */
export function offlinePageUrl(url: URL): string {
  const page = localizedPath("/hors-ligne", localeOf(url.pathname));
  return `${page}?from=${encodeURIComponent(url.pathname + url.search)}`;
}

/** La version publique, sans aucune donnée, du formulaire « Planter un arbre ». */
export function offlineWizardUrl(url: URL): string {
  return localizedPath("/hors-ligne/planter", localeOf(url.pathname));
}

/** Une réponse que le serveur dit personnelle ne se garde pas, quelle que soit son adresse. */
export function isStorable(response: Response): boolean {
  return response.status === 200 && !/\b(?:private|no-store)\b/i.test(response.headers.get("cache-control") ?? "");
}
