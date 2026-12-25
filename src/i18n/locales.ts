// Les scripts Node (scripts/locales.mjs) lisent les trois listes ci-dessous telles qu'elles sont
// écrites : des codes en toutes lettres, sans calcul.

// Langues prioritaires (cahier des charges, section 13.1). Elles sont validées.
const validatedLocales = ["fr", "en"] as const;

// Brouillons : traductions complètes, à faire relire par un locuteur natif (docs/DECISIONS.md).
export const draftLocales = ["es", "pt", "ar"] as const;

// LA constante à changer une fois une traduction relue, par exemple ["es"]. La langue est alors
// servie partout : adresses, sélecteur, hreflang, plan du site, hors ligne.
const releasedDrafts = [] as const satisfies readonly (typeof draftLocales)[number][];

/** Langues servies en production. */
export const locales = [...validatedLocales, ...releasedDrafts] as const;

/** Toutes les langues dont un fichier de messages existe : ce qu'une requête a le droit de nommer. */
export const allLocales = [...validatedLocales, ...draftLocales] as const;

export type Locale = (typeof allLocales)[number];

/** Brouillons pas encore publiés : servis seulement par un build d'essai (voir routing.ts). */
export const previewLocales: readonly Locale[] = draftLocales.filter(
  (locale) => !(releasedDrafts as readonly Locale[]).includes(locale),
);

export const defaultLocale = "fr" satisfies Locale;

const rightToLeftLocales: ReadonlySet<Locale> = new Set(["ar"]);

export function getDirection(locale: Locale): "ltr" | "rtl" {
  return rightToLeftLocales.has(locale) ? "rtl" : "ltr";
}

export function isPreviewLocale(locale: Locale): boolean {
  return previewLocales.includes(locale);
}
