// Le plan du site et robots.txt, à partir de ce que la base a montré (src/services/seo/sitemap.ts).

import type { MetadataRoute } from "next";

import { closedAreas, staticPages, type StaticPagePath } from "@/constants/seo";
import { routing } from "@/i18n/routing";

import { languageUrls, pageUrl, siteOrigin, type Href } from "./urls";

/** Une entrée par page et par langue, chacune disant où trouver les autres. */
export function localizedEntries(hrefs: readonly Href[]): MetadataRoute.Sitemap {
  return hrefs.flatMap((href) => {
    const languages = languageUrls(href);
    return routing.locales.map((locale) => ({ url: pageUrl(locale, href), alternates: { languages } }));
  });
}

const numbered = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => String(from + i));

type MainPages = { galleryPages: number; rankingPages: number; newsPages?: number; articles?: readonly string[] };

/** Les pages publiques : les fixes, les pages numérotées (galerie, classement, actualités), puis les actualités. */
export function mainSitemapPages({ galleryPages, rankingPages, newsPages = 0, articles = [] }: MainPages): Href[] {
  const fixed = (Object.keys(staticPages) as StaticPagePath[]).filter((path) => staticPages[path].sitemap);
  return [
    ...fixed,
    // La première page de la galerie est la galerie elle-même.
    ...numbered(2, galleryPages).map((page) => ({ pathname: "/galerie/page/[page]" as const, params: { page } })),
    ...numbered(1, rankingPages).map((page) => ({ pathname: "/statistiques/pays/[page]" as const, params: { page } })),
    ...numbered(2, newsPages).map((page) => ({ pathname: "/actualites/page/[page]" as const, params: { page } })),
    ...articles.map((slug) => ({ pathname: "/actualites/[slug]" as const, params: { slug } })),
  ];
}

export const profilePages = (ids: readonly string[]): Href[] =>
  ids.map((id) => ({ pathname: "/profil/[id]" as const, params: { id } }));

/** Les boutiques ouvertes, puis les produits en vente. */
export const cataloguePages = ({ shops, products }: { shops: readonly string[]; products: readonly string[] }): Href[] => [
  ...shops.map((id) => ({ pathname: "/boutique/[id]" as const, params: { id } })),
  ...products.map((id) => ({ pathname: "/marketplace/[id]" as const, params: { id } })),
];

/** L'adresse d'un fichier du plan, tel que Next.js le sert. */
const sitemapUrl = (folder: "profils" | "catalogue", id: number) => `${siteOrigin()}/${folder}/sitemap/${id}.xml`;

export function robotsRules(
  profileFiles: readonly { id: number }[],
  catalogueFiles: readonly { id: number }[] = [],
): MetadataRoute.Robots {
  const closed = closedAreas.flatMap((area) => [area, ...routing.locales.map((locale) => `/${locale}${area}`)]);
  return {
    // Les images de partage dessinées à la demande sont sous /api/ : les réseaux doivent les lire.
    rules: { userAgent: "*", allow: ["/", "/api/og/"], disallow: ["/api/", ...closed] },
    sitemap: [
      `${siteOrigin()}/sitemap.xml`,
      ...profileFiles.map(({ id }) => sitemapUrl("profils", id)),
      ...catalogueFiles.map(({ id }) => sitemapUrl("catalogue", id)),
    ],
  };
}
