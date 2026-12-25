// Les métadonnées d'une page publique : titre, description, adresse de référence, versions dans les
// autres langues et aperçu montré quand le lien est partagé.

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { shareImage, shareImagePath, openGraphLocales, staticPages, type StaticPagePath } from "@/constants/seo";
import { SITE_NAME } from "@/constants/site";
import type { Locale } from "@/i18n/locales";
import { initLocale } from "@/i18n/server";

import { assetUrl, languageUrls, pageUrl, type Href } from "./urls";

export type PageSeo = {
  href: Href;
  /** `absolute` : le titre tel quel, sans le nom du site ajouté à la fin. */
  title: string | { absolute: string };
  description: string;
  /** Une image propre à la page. Sans elle, l'image de partage du site. */
  image?: string;
  /** Sa taille, quand elle est connue : les réseaux l'affichent alors dès le premier partage. */
  imageSize?: { width: number; height: number };
  type?: "website" | "profile";
};

export async function pageMetadata(locale: Locale, page: PageSeo): Promise<Metadata> {
  const { href, title, description, image, imageSize, type = "website" } = page;
  const t = await getTranslations({ locale, namespace: "seo" });
  const url = pageUrl(locale, href);
  const heading = typeof title === "string" ? title : title.absolute;
  const images = image
    ? [{ url: image, alt: heading, ...imageSize }]
    : [{ url: assetUrl(shareImagePath(locale)), alt: t("imageAlt"), ...shareImage }];

  return {
    title,
    description,
    alternates: { canonical: url, languages: languageUrls(href) },
    openGraph: {
      type,
      siteName: SITE_NAME,
      locale: openGraphLocales[locale],
      url,
      title: heading,
      description,
      images,
    },
    twitter: { card: "summary_large_image", title: heading, description, images },
  };
}

/** Le titre et la description d'une page aux textes fixes, dans la langue demandée. */
export async function staticPageTexts(locale: Locale, path: StaticPagePath): Promise<{ title: string; description: string }> {
  const t = await getTranslations({ locale });
  const keys = staticPages[path];
  // Les clés sont vérifiées une à une par tests/unit/seo : TypeScript ne les connaît pas ici.
  const text = t as unknown as (key: string) => string;
  // Le titre de l'accueil n'est qu'à lui : lu en toutes lettres, pour que check:i18n le voie.
  const seo = await getTranslations({ locale, namespace: "seo" });
  return { title: path === "/" ? seo("homeTitle") : text(keys.title), description: text(keys.description) };
}

export async function staticPageMetadata(locale: Locale, path: StaticPagePath): Promise<Metadata> {
  const { title, description } = await staticPageTexts(locale, path);

  // Une page qu'aucun moteur ne doit garder n'a ni adresse de référence, ni versions à déclarer.
  if ("index" in staticPages[path]) return { title, description, robots: { index: false, follow: false } };

  return pageMetadata(locale, {
    href: path,
    title: path === "/" ? { absolute: `${SITE_NAME} · ${title}` } : title,
    description,
  });
}

/** Le `generateMetadata` d'un fichier de route : `export const generateMetadata = staticMetadata("/contact")`. */
export function staticMetadata(path: StaticPagePath) {
  // Next passe aussi `searchParams` : elles ne changent ni le titre ni la description.
  return async ({ params }: { params: Promise<{ locale: string }>; searchParams?: unknown }): Promise<Metadata> =>
    staticPageMetadata(await initLocale(params), path);
}
