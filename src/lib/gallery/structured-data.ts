// Données structurées Schema.org d'un profil public : une personne, avec ce qu'elle montre déjà.

import type { PublicProfile } from "./types";

export { serializeStructuredData } from "@/lib/seo/structured-data";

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
