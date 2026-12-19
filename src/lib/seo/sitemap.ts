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

/** Les pages publiques : les fixes, puis les pages numérotées de la galerie et du classement. */
export function mainSitemapPages({ galleryPages, rankingPages }: { galleryPages: number; rankingPages: number }): Href[] {
  const fixed = (Object.keys(staticPages) as StaticPagePath[]).filter((path) => staticPages[path].sitemap);
  return [
    ...fixed,
    // La première page de la galerie est la galerie elle-même.
    ...numbered(2, galleryPages).map((page) => ({ pathname: "/galerie/page/[page]" as const, params: { page } })),
    ...numbered(1, rankingPages).map((page) => ({ pathname: "/statistiques/pays/[page]" as const, params: { page } })),
  ];
}

export const profilePages = (ids: readonly string[]): Href[] =>
  ids.map((id) => ({ pathname: "/profil/[id]" as const, params: { id } }));

/** L'adresse d'un fichier du plan des profils, tel que Next.js le sert. */
export const profileSitemapUrl = (id: number) => `${siteOrigin()}/profils/sitemap/${id}.xml`;

export function robotsRules(profileFiles: readonly { id: number }[]): MetadataRoute.Robots {
  const closed = closedAreas.flatMap((area) => [area, ...routing.locales.map((locale) => `/${locale}${area}`)]);
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", ...closed] },
    sitemap: [`${siteOrigin()}/sitemap.xml`, ...profileFiles.map(({ id }) => profileSitemapUrl(id))],
  };
}
