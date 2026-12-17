import { features } from "../../../src/constants/features";
import en from "../../../src/i18n/messages/en.json" with { type: "json" };
import fr from "../../../src/i18n/messages/fr.json" with { type: "json" };
import { routing } from "../../../src/i18n/routing";

import type { Account } from "./session";

export const messages = { fr, en };

export type ServedLocale = keyof typeof messages;

// Pages dont le module n'existe pas encore : elles répondent 404 (voir constants/features.ts).
const disabled = new Set<string>(features.marketplace ? [] : ["/marketplace", "/boutique"]);

// Pages réservées aux personnes connectées (src/lib/security/route-policy.ts).
const restricted = (route: string) => route === "/planter" || /^\/(?:dashboard|admin)(?:\/|$)/.test(route);

type ServedPage = { locale: ServedLocale; path: string; account?: Account };

/** Toutes les pages publiques servies, dans chaque langue, avec leur URL traduite. */
export const publicPages: ServedPage[] = (["fr", "en"] as const).flatMap((locale) =>
  Object.entries(routing.pathnames)
    .filter(([route]) => !disabled.has(route) && !restricted(route))
    .map(([, localized]) => {
      // Une adresse paginée est visitée à sa première page.
      const path = (typeof localized === "string" ? localized : localized[locale]).replace("[page]", "1");
      return { locale, path: `/${locale}${path === "/" ? "" : path}` };
    }),
);

/** Les pages privées, avec le compte du seed qui peut les ouvrir. */
export const privatePages: ServedPage[] = [
  { locale: "fr", path: "/fr/planter", account: "user" },
  { locale: "en", path: "/en/plant", account: "user" },
  { locale: "fr", path: "/fr/dashboard", account: "user" },
  { locale: "en", path: "/en/dashboard", account: "user" },
  { locale: "fr", path: "/fr/dashboard/plantations", account: "user" },
  { locale: "en", path: "/en/dashboard/trees", account: "user" },
  { locale: "fr", path: "/fr/dashboard/parametres", account: "user" },
  { locale: "en", path: "/en/dashboard/settings", account: "user" },
  { locale: "fr", path: "/fr/admin", account: "moderator" },
  { locale: "en", path: "/en/admin", account: "moderator" },
  { locale: "fr", path: "/fr/admin/plantations", account: "moderator" },
  { locale: "en", path: "/en/admin/trees", account: "moderator" },
];
