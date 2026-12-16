// Langues prioritaires (cahier des charges, section 13.1).
// next-intl sera branché sur cette liste au Prompt 03.
export const locales = ["fr", "en"] as const;

export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "fr";
