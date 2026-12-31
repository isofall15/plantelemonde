import { features } from "../../../src/constants/features";
import en from "../../../src/i18n/messages/en.json" with { type: "json" };
import fr from "../../../src/i18n/messages/fr.json" with { type: "json" };
import { routing } from "../../../src/i18n/routing";

import type { Account } from "./session";

export const messages = { fr, en };

export type ServedLocale = keyof typeof messages;

// Pages dont le module n'existe pas encore : elles répondent 404 (voir constants/features.ts).
const disabled = new Set<string>(features.marketplace ? [] : ["/marketplace", "/boutique"]);

// Adresses qui ne sont pas des pages à visiter une à une : un profil demande un compte, une page
// numérotée de la galerie demande assez d'arbres, et /profil seul renvoie vers la galerie. Chacune
// a ses tests dans gallery.spec.ts ; la fiche d'un arbre, dans social.spec.ts ; un reçu de don demande
// un lien signé (donations.spec.ts) ; la page d'une boutique, une boutique ouverte (shops.spec.ts) ;
// la fiche d'un produit, un produit en vente (marketplace.spec.ts) ; un article ou une page suivante
// des actualités, assez d'articles (admin-content.spec.ts).
const dynamic = new Set([
  "/profil",
  "/profil/[id]",
  "/galerie/page/[page]",
  "/galerie/arbre/[id]",
  "/sponsoring/recu",
  "/boutique/[id]",
  "/marketplace/[id]",
  "/actualites/[slug]",
  "/actualites/page/[page]",
]);

// Pages réservées aux personnes connectées (src/lib/security/route-policy.ts).
const restricted = (route: string) => route === "/planter" || /^\/(?:dashboard|admin)(?:\/|$)/.test(route);

type ServedPage = { locale: ServedLocale; path: string; account?: Account };

/** Toutes les pages publiques servies, dans chaque langue, avec leur URL traduite. */
export const publicPages: ServedPage[] = (["fr", "en"] as const).flatMap((locale) =>
  Object.entries(routing.pathnames)
    .filter(([route]) => !disabled.has(route) && !restricted(route) && !dynamic.has(route))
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
  { locale: "fr", path: "/fr/dashboard/notifications", account: "user" },
  { locale: "en", path: "/en/dashboard/notifications", account: "user" },
  { locale: "fr", path: "/fr/dashboard/sponsoring", account: "user" },
  { locale: "en", path: "/en/dashboard/sponsorships", account: "user" },
  { locale: "fr", path: "/fr/dashboard/boutiques", account: "user" },
  { locale: "en", path: "/en/dashboard/shops", account: "user" },
  { locale: "fr", path: "/fr/dashboard/boutiques/nouvelle", account: "user" },
  { locale: "en", path: "/en/dashboard/shops/new", account: "user" },
  { locale: "fr", path: "/fr/admin", account: "moderator" },
  { locale: "en", path: "/en/admin", account: "moderator" },
  { locale: "fr", path: "/fr/admin/plantations", account: "moderator" },
  { locale: "en", path: "/en/admin/trees", account: "moderator" },
  { locale: "fr", path: "/fr/admin/signalements", account: "moderator" },
  { locale: "en", path: "/en/admin/reports", account: "moderator" },
];
