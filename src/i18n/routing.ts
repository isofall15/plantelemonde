import { defineRouting } from "next-intl/routing";

import { allLocales, defaultLocale, locales, type Locale } from "./locales";

// Les traductions non relues (es, pt, ar) restent désactivées. Seul le build des essais de droite à
// gauche (playwright.rtl.config.ts) les sert. La variable est lue au build.
const enabledLocales: readonly Locale[] =
  process.env.NEXT_PUBLIC_I18N_PREVIEW_DRAFTS === "1" ? allLocales : locales;

export const routing = defineRouting({
  locales: enabledLocales,
  defaultLocale,
  localePrefix: "always",
  // Ne contient que le code de la langue. Sans `maxAge`, next-intl poserait un cookie de session,
  // et le choix serait oublié à la fermeture du navigateur.
  localeCookie: {
    name: "NEXT_LOCALE",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
  },
  // Clé : le dossier sous src/app/[locale]/. Valeur : l'URL visible dans chaque langue.
  // Une langue sans URL déclarée utilise le nom du dossier.
  pathnames: {
    "/": "/",
    "/planter": { fr: "/planter", en: "/plant" },
    "/carte": { fr: "/carte", en: "/map" },
    "/galerie": { fr: "/galerie", en: "/gallery" },
    "/galerie/page/[page]": { fr: "/galerie/page/[page]", en: "/gallery/page/[page]" },
    "/galerie/arbre/[id]": { fr: "/galerie/arbre/[id]", en: "/gallery/tree/[id]" },
    "/statistiques": { fr: "/statistiques", en: "/statistics" },
    "/statistiques/pays/[page]": { fr: "/statistiques/pays/[page]", en: "/statistics/countries/[page]" },
    "/a-propos": { fr: "/a-propos", en: "/about" },
    "/actualites": { fr: "/actualites", en: "/news" },
    "/actualites/[slug]": { fr: "/actualites/[slug]", en: "/news/[slug]" },
    "/actualites/page/[page]": { fr: "/actualites/page/[page]", en: "/news/page/[page]" },
    "/partenaires": { fr: "/partenaires", en: "/partners" },
    "/contact": "/contact",
    // Sans réseau : la page de repli et le formulaire, installés par le Service Worker.
    "/hors-ligne": { fr: "/hors-ligne", en: "/offline" },
    "/hors-ligne/planter": { fr: "/hors-ligne/planter", en: "/offline/plant" },
    "/sponsoring": { fr: "/sponsoring", en: "/sponsor" },
    // Suivi d'un paiement et reçu : l'adresse porte la référence du sponsoring et son lien signé.
    "/sponsoring/retour": { fr: "/sponsoring/retour", en: "/sponsor/return" },
    "/sponsoring/recu": { fr: "/sponsoring/recu", en: "/sponsor/receipt" },
    "/marketplace": "/marketplace",
    "/marketplace/[id]": "/marketplace/[id]",
    "/boutique": { fr: "/boutique", en: "/shop" },
    "/boutique/[id]": { fr: "/boutique/[id]", en: "/shop/[id]" },
    "/profil": { fr: "/profil", en: "/profile" },
    "/profil/[id]": { fr: "/profil/[id]", en: "/profile/[id]" },
    "/connexion": { fr: "/connexion", en: "/login" },
    "/inscription": { fr: "/inscription", en: "/signup" },
    "/verification": "/verification",
    "/mot-de-passe-oublie": { fr: "/mot-de-passe-oublie", en: "/forgot-password" },
    "/reinitialiser-mot-de-passe": { fr: "/reinitialiser-mot-de-passe", en: "/reset-password" },
    "/mentions-legales": { fr: "/mentions-legales", en: "/legal-notice" },
    "/politique-de-confidentialite": { fr: "/politique-de-confidentialite", en: "/privacy-policy" },
    "/dashboard": "/dashboard",
    "/dashboard/plantations": { fr: "/dashboard/plantations", en: "/dashboard/trees" },
    "/dashboard/plantations/[id]": { fr: "/dashboard/plantations/[id]", en: "/dashboard/trees/[id]" },
    "/dashboard/plantations/[id]/corriger": { fr: "/dashboard/plantations/[id]/corriger", en: "/dashboard/trees/[id]/edit" },
    "/dashboard/parametres": { fr: "/dashboard/parametres", en: "/dashboard/settings" },
    "/dashboard/notifications": "/dashboard/notifications",
    "/dashboard/sponsoring": { fr: "/dashboard/sponsoring", en: "/dashboard/sponsorships" },
    "/dashboard/boutiques": { fr: "/dashboard/boutiques", en: "/dashboard/shops" },
    "/dashboard/boutiques/nouvelle": { fr: "/dashboard/boutiques/nouvelle", en: "/dashboard/shops/new" },
    "/dashboard/boutiques/[id]": { fr: "/dashboard/boutiques/[id]", en: "/dashboard/shops/[id]" },
    "/dashboard/boutiques/[id]/produits": { fr: "/dashboard/boutiques/[id]/produits", en: "/dashboard/shops/[id]/products" },
    "/dashboard/boutiques/[id]/produits/nouveau": {
      fr: "/dashboard/boutiques/[id]/produits/nouveau",
      en: "/dashboard/shops/[id]/products/new",
    },
    "/dashboard/boutiques/[id]/produits/[productId]": {
      fr: "/dashboard/boutiques/[id]/produits/[productId]",
      en: "/dashboard/shops/[id]/products/[productId]",
    },
    "/dashboard/messages": "/dashboard/messages",
    "/dashboard/messages/[id]": "/dashboard/messages/[id]",
    "/admin": "/admin",
    "/admin/plantations": { fr: "/admin/plantations", en: "/admin/trees" },
    "/admin/plantations/[id]": { fr: "/admin/plantations/[id]", en: "/admin/trees/[id]" },
    "/admin/signalements": { fr: "/admin/signalements", en: "/admin/reports" },
    "/admin/commentaires": { fr: "/admin/commentaires", en: "/admin/comments" },
    "/admin/galerie": { fr: "/admin/galerie", en: "/admin/gallery" },
    "/admin/boutiques": { fr: "/admin/boutiques", en: "/admin/shops" },
    "/admin/produits": { fr: "/admin/produits", en: "/admin/products" },
    "/admin/contenus": { fr: "/admin/contenus", en: "/admin/content" },
    "/admin/contenus/actualites": { fr: "/admin/contenus/actualites", en: "/admin/content/news" },
    "/admin/contenus/actualites/[id]": { fr: "/admin/contenus/actualites/[id]", en: "/admin/content/news/[id]" },
    "/admin/contenus/partenaires": { fr: "/admin/contenus/partenaires", en: "/admin/content/partners" },
    "/admin/contenus/equipe": { fr: "/admin/contenus/equipe", en: "/admin/content/team" },
    "/admin/contenus/pages": { fr: "/admin/contenus/pages", en: "/admin/content/pages" },
    "/admin/contenus/categories": { fr: "/admin/contenus/categories", en: "/admin/content/categories" },
    "/admin/finances": "/admin/finances",
    "/admin/frequentation": { fr: "/admin/frequentation", en: "/admin/traffic" },
    "/admin/journal": { fr: "/admin/journal", en: "/admin/audit-log" },
    "/admin/parametres": { fr: "/admin/parametres", en: "/admin/settings" },
    "/admin/utilisateurs": { fr: "/admin/utilisateurs", en: "/admin/users" },
    "/admin/utilisateurs/[id]": { fr: "/admin/utilisateurs/[id]", en: "/admin/users/[id]" },
  },
});
