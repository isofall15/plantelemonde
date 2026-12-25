// Les champs que toute page publique ajoute à son titre et à sa description. Écrits à la main, à
// partir des adresses attendues, pour ne pas vérifier le code avec lui-même.

import { locales } from "@/i18n/locales";

const SITE = "https://www.plantelemonde.com";
const OG_LOCALES = { fr: "fr_FR", en: "en_US" } as const;
const IMAGE_ALT = {
  fr: "PlanteleMonde\u00a0: ensemble, reboisons le monde",
  en: "PlanteleMonde: together, let’s reforest the world",
} as const;

/** Un brouillon publié garde les noms de dossier, c'est-à-dire l'adresse française, sous son préfixe. */
export function releasedUrls(frenchPath: string): Record<string, string> {
  return Object.fromEntries(locales.slice(2).map((locale) => [locale, `${SITE}/${locale}${frenchPath.slice(3)}`]));
}

type Options = {
  locale: "fr" | "en";
  /** Les deux adresses de la page, sans le nom du site. */
  paths: { fr: string; en: string };
  title: string;
  description: string;
  image?: string;
  type?: "website" | "profile";
};

export function seoFields({ locale, paths, title, description, image, type = "website" }: Options) {
  const url = `${SITE}${paths[locale]}`;
  const images = image
    ? [{ url: image, alt: title }]
    : [{ url: `${SITE}/images/partage-${locale}.jpg`, alt: IMAGE_ALT[locale], width: 1200, height: 630 }];
  return {
    alternates: {
      canonical: url,
      languages: {
        fr: `${SITE}${paths.fr}`,
        en: `${SITE}${paths.en}`,
        ...releasedUrls(paths.fr),
        "x-default": `${SITE}${paths.fr}`,
      },
    },
    openGraph: { type, siteName: "PlanteleMonde", locale: OG_LOCALES[locale], url, title, description, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
