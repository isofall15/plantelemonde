// Données structurées Schema.org : ce que les moteurs de recherche lisent en plus du texte.

import { CONTACT, SITE_NAME, SOCIAL_LINKS } from "@/constants/site";
import type { Locale } from "@/i18n/locales";
import { truncateText } from "@/lib/gallery/text";

import { assetUrl, pageUrl, siteOrigin } from "./urls";

const organizationId = () => `${siteOrigin()}/#organization`;

export function organizationData() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": organizationId(),
    name: SITE_NAME,
    url: siteOrigin(),
    logo: assetUrl("/icons/icon-512.png"),
    email: CONTACT.email,
    telephone: CONTACT.phone,
    address: {
      "@type": "PostalAddress",
      addressLocality: CONTACT.places.slice(0, -1).join(", "),
      addressRegion: CONTACT.places.at(-1),
      addressCountry: CONTACT.countryCode,
    },
    ...(SOCIAL_LINKS.length > 0 ? { sameAs: SOCIAL_LINKS.map((link) => link.url) } : {}),
  };
}

export function websiteData(locale: Locale) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${siteOrigin()}/#website`,
    name: SITE_NAME,
    url: pageUrl(locale, "/"),
    inLanguage: locale,
    publisher: { "@id": organizationId() },
  };
}

type ArticleContext = {
  url: string;
  headline: string;
  description: string;
  /** Date et heure de publication, telles que la base les donne. */
  publishedAt: string;
  image: string;
  locale: Locale;
};

/** Une actualité : écrite et publiée par PlanteleMonde. */
export function articleData({ url, headline, description, publishedAt, image, locale }: ArticleContext) {
  const publisher = { "@type": "Organization", "@id": organizationId(), name: SITE_NAME, url: siteOrigin() };
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    // Au-delà de 110 caractères, les moteurs ignorent le titre.
    headline: truncateText(headline, 110),
    description,
    url,
    mainEntityOfPage: url,
    datePublished: publishedAt,
    inLanguage: locale,
    image: [image],
    author: publisher,
    publisher: { ...publisher, logo: { "@type": "ImageObject", url: assetUrl("/icons/icon-512.png") } },
  };
}

/** Le chemin depuis l'accueil jusqu'à la page, dans l'ordre. */
export function breadcrumbData(trail: readonly { name: string; url: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map(({ name, url }, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name,
      item: url,
    })),
  };
}

/**
 * Le JSON qui entre dans une balise `<script type="application/ld+json">`. Des textes viennent des
 * personnes : un « </script> » dans une biographie fermerait la balise et ouvrirait la page à du
 * code. « < », « > », « & » et les séparateurs de ligne sont donc écrits en \uXXXX, ce qui ne
 * change rien pour qui lit le JSON.
 */
export function serializeStructuredData(data: object): string {
  return JSON.stringify(data).replace(/[<>&\u2028\u2029]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
}
