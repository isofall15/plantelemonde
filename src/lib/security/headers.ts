// En-têtes de sécurité (chaque choix est expliqué dans docs/SECURITY.md). Lu par le proxy et par
// next.config.ts : aucun import par alias ici.

import { tileProvider } from "../../constants/map";
import { noIndexPaths } from "../../constants/seo";
import { routing } from "../../i18n/routing";
import { DATA_SAVER_BOOT_HASH } from "../utils/data-saver";

const TURNSTILE = "https://challenges.cloudflare.com";
// Fonds de carte : leurs origines sont déclarées avec le fournisseur, dans src/constants/map.ts.
// SasPay n'y figure pas : le navigateur est redirigé vers sa page, il ne l'appelle jamais.
const MAP_TILES = tileProvider.origins;

type CspOptions = {
  /** Présent sur les pages rendues à chaque requête ; absent sur les pages statiques. */
  nonce?: string | null;
  supabaseUrl?: string | undefined;
  dev?: boolean;
};

function originsOf(url: string | undefined): { http: string[]; ws: string[] } {
  if (!url || !URL.canParse(url)) return { http: [], ws: [] };
  const { origin } = new URL(url);
  return { http: [origin], ws: [origin.replace(/^http/, "ws")] };
}

export function contentSecurityPolicy({
  nonce = null,
  supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL,
  dev = process.env.NODE_ENV !== "production",
}: CspOptions = {}): string {
  const supabase = originsOf(supabaseUrl);

  // Une page statique est la même pour tout le monde : elle ne peut pas porter de nonce, et
  // Next.js y écrit des scripts en ligne.
  const scripts = nonce
    ? ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", `'${DATA_SAVER_BOOT_HASH}'`, TURNSTILE]
    : ["'self'", "'unsafe-inline'", TURNSTILE];
  // React a besoin d'eval en développement, pour ses messages d'erreur.
  if (dev) scripts.push("'unsafe-eval'");

  const directives: Record<string, readonly string[]> = {
    "default-src": ["'self'"],
    "script-src": scripts,
    // Les scripts en ligne admis sur les pages statiques sont des blocs, jamais des attributs :
    // un `onerror=` glissé dans un contenu ne s'exécute pas.
    "script-src-attr": ["'none'"],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", ...supabase.http, ...MAP_TILES],
    "font-src": ["'self'"],
    "media-src": ["'self'", "blob:", ...supabase.http],
    "connect-src": ["'self'", ...supabase.http, ...supabase.ws, ...(dev ? ["ws:"] : [])],
    "frame-src": [TURNSTILE],
    "worker-src": ["'self'"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };

  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}

/**
 * La CSP du Service Worker vient des en-têtes de son propre fichier : ce qu'il a le droit d'aller
 * chercher pour le mettre en cache, et rien d'autre.
 */
export function serviceWorkerCsp(supabaseUrl: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_URL): string {
  const connect = ["'self'", ...originsOf(supabaseUrl).http, ...MAP_TILES];
  return `default-src 'none'; script-src 'self'; connect-src ${connect.join(" ")}; frame-ancestors 'none'`;
}

export const noIndex = { key: "X-Robots-Tag", value: "noindex, nofollow" } as const;

// Une sélection de la galerie (`?country=SN`) montre des arbres déjà présents dans les pages
// numérotées : elle n'a pas à être indexée, mais ses liens vers les profils, si.
export const noIndexFollow = { key: "X-Robots-Tag", value: "noindex, follow" } as const;

/** Les paramètres d'adresse qui font d'une page de la galerie une sélection. */
export const galleryFilterParams = ["country", "continent", "tree", "q", "sort"] as const;

/** Les paramètres d'adresse qui font de la marketplace une sélection. */
export const marketplaceFilterParams = ["q", "category", "country", "city", "currency", "min", "max", "sort"] as const;

/** L'adresse d'un chemin interne dans une langue, telle que le visiteur la voit. */
function localizedPath(path: string, locale: string): string {
  const entry = (routing.pathnames as Record<string, string | Record<string, string>>)[path];
  return (typeof entry === "string" ? entry : entry?.[locale]) ?? path;
}

type Header = { key: string; value: string };
type HeaderRule = {
  source: string;
  headers: Header[];
  /** La règle ne s'applique que si la requête porte ce paramètre d'adresse. */
  has?: { type: "query"; key: string }[];
};

/**
 * Règles pour `headers()` de next.config.ts. Quand deux règles posent le même en-tête, la
 * dernière l'emporte ; le proxy remplace ensuite la CSP des pages privées.
 */
export function headerRules(): HeaderRule[] {
  return [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: contentSecurityPolicy() },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        {
          key: "Permissions-Policy",
          value: "geolocation=(self), camera=(self), microphone=(), payment=(), usb=(), browsing-topics=()",
        },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      ],
    },
    {
      source: "/sw.js",
      headers: [
        { key: "Content-Security-Policy", value: serviceWorkerCsp() },
        // Le navigateur doit voir une nouvelle version dès qu'elle est publiée.
        { key: "Cache-Control", value: "no-cache" },
      ],
    },
    {
      source: "/api/:path*",
      headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'" }, noIndex],
    },
    // Les images du dépôt ne changent pas de nom avec leur contenu : un jour en cache, puis une
    // semaine pendant laquelle l'ancienne sert encore le temps de revérifier.
    ...["/icons/:path*", "/logos/:path*", "/images/:path*"].map((source) => ({
      source,
      headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
    })),
    // Les adresses sans préfixe de langue répondent par une redirection : elles aussi le disent.
    { source: "/:area(dashboard|admin)/:path*", headers: [noIndex] },
    { source: "/:locale/:area(dashboard|admin)/:path*", headers: [noIndex] },
    // Les autres pages à ne pas garder, sous leur adresse de chaque langue.
    ...noIndexPaths.flatMap((path) =>
      routing.locales.map((locale) => ({ source: `/${locale}${localizedPath(path, locale)}/:path*`, headers: [noIndex] })),
    ),
    // Une page statique ne peut pas lire son adresse : l'en-tête est posé ici, avant elle. Une règle
    // par paramètre, car `has` demande qu'ils soient tous présents.
    ...galleryFilterParams.map((key) => ({
      source: "/:locale/:page(galerie|gallery)",
      has: [{ type: "query" as const, key }],
      headers: [noIndexFollow],
    })),
    // De même pour la marketplace : ses produits ont leur propre fiche, qui s'indexe.
    ...marketplaceFilterParams.map((key) => ({
      source: "/:locale/marketplace",
      has: [{ type: "query" as const, key }],
      headers: [noIndexFollow],
    })),
  ];
}
