// Langues prioritaires (cahier des charges, section 13.1). Elles sont validées et servies.
export const locales = ["fr", "en"] as const;

// Langues à l'essai : servies seulement par un build qui les active (voir routing.ts).
// Leurs traductions peuvent être incomplètes, les clés manquantes sont prises en français.
export const previewLocales = ["ar"] as const;

export type Locale = (typeof locales)[number] | (typeof previewLocales)[number];

export const defaultLocale = "fr" satisfies Locale;

const rightToLeftLocales: ReadonlySet<Locale> = new Set(["ar"]);

export function getDirection(locale: Locale): "ltr" | "rtl" {
  return rightToLeftLocales.has(locale) ? "rtl" : "ltr";
}

export function isPreviewLocale(locale: Locale): boolean {
  return (previewLocales as readonly Locale[]).includes(locale);
}
