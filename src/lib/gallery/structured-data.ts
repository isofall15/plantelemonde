// Données structurées Schema.org d'un profil public : une personne, avec ce qu'elle montre déjà.

import type { PublicProfile } from "./types";

type Context = {
  /** Adresse complète du profil. */
  url: string;
  /** Nom à publier, « un planteur » si la personne n'en a pas donné. */
  name: string;
  site: string;
};

export function personData(profile: PublicProfile, { url, name, site }: Context) {
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    name,
    url,
    ...(profile.avatar ? { image: profile.avatar } : {}),
    ...(profile.bio ? { description: profile.bio } : {}),
    ...(profile.country || profile.city
      ? {
          address: {
            "@type": "PostalAddress",
            ...(profile.city ? { addressLocality: profile.city } : {}),
            ...(profile.country ? { addressCountry: profile.country } : {}),
          },
        }
      : {}),
    memberOf: { "@type": "Organization", name: site },
  };
}

/**
 * Le JSON qui entre dans une balise `<script type="application/ld+json">`. Les textes viennent de la
 * personne : un « </script> » dans sa biographie fermerait la balise et ouvrirait la page à du
 * code. « < », « > », « & » et les séparateurs de ligne sont donc écrits en \uXXXX, ce qui ne
 * change rien pour qui lit le JSON.
 */
export function serializeStructuredData(data: object): string {
  return JSON.stringify(data).replace(/[<>&\u2028\u2029]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
}
