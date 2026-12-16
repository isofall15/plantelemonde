import { features } from "../../../src/constants/features";
import en from "../../../src/i18n/messages/en.json" with { type: "json" };
import fr from "../../../src/i18n/messages/fr.json" with { type: "json" };
import { routing } from "../../../src/i18n/routing";

export const messages = { fr, en };

export type ServedLocale = keyof typeof messages;

// Pages dont le module n'existe pas encore : elles répondent 404 (voir constants/features.ts).
const disabled = new Set<string>(features.marketplace ? [] : ["/marketplace", "/boutique"]);

/** Toutes les pages publiques servies, dans chaque langue, avec leur URL traduite. */
export const publicPages = (["fr", "en"] as const).flatMap((locale) =>
  Object.entries(routing.pathnames)
    .filter(([route]) => !disabled.has(route))
    .map(([, localized]) => {
      const path = typeof localized === "string" ? localized : localized[locale];
      return { locale, path: `/${locale}${path === "/" ? "" : path}` };
    }),
);
