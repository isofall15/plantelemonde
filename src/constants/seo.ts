// Ce que les moteurs de recherche et les liens partagés voient du site. Les textes sont dans les
// traductions : ici, des clés, des adresses et des réglages. Aucun import par alias : ce fichier
// est aussi lu par next.config.ts, à travers src/lib/security/headers.ts.

type StaticPage = {
  /** Clés de traduction du titre et de la description. */
  title: string;
  description: string;
  /** Proposée aux moteurs de recherche dans le plan du site. */
  sitemap: boolean;
  /** Faux : aucun moteur ne doit garder la page. */
  index?: false;
};

/** Pages publiques dont le titre et la description ne dépendent d'aucune donnée. */
export const staticPages = {
  "/": { title: "seo.homeTitle", description: "home.signature", sitemap: true },
  "/a-propos": { title: "about.title", description: "about.description", sitemap: true },
  "/actualites": { title: "pages.news.title", description: "pages.news.description", sitemap: true },
  "/partenaires": { title: "pages.partners.title", description: "pages.partners.description", sitemap: true },
  "/contact": { title: "pages.contact.title", description: "pages.contact.description", sitemap: true },
  "/carte": { title: "pages.map.title", description: "pages.map.description", sitemap: true },
  "/galerie": { title: "pages.gallery.title", description: "pages.gallery.description", sitemap: true },
  "/statistiques": { title: "pages.statistics.title", description: "pages.statistics.description", sitemap: true },
  "/inscription": { title: "pages.signup.title", description: "pages.signup.description", sitemap: true },
  "/connexion": { title: "pages.login.title", description: "pages.login.description", sitemap: true },
  "/mentions-legales": { title: "pages.legalNotice.title", description: "pages.legalNotice.description", sitemap: true },
  "/politique-de-confidentialite": { title: "pages.privacy.title", description: "pages.privacy.description", sitemap: true },
  "/don": { title: "pages.donate.title", description: "pages.donate.description", sitemap: true },
  "/marketplace": { title: "pages.marketplace.title", description: "pages.marketplace.description", sitemap: true },
  // Pages encore provisoires : elles rejoindront le plan du site avec leur vrai contenu.
  "/boutique": { title: "pages.shop.title", description: "pages.shop.description", sitemap: false },
  "/mot-de-passe-oublie": { title: "pages.forgotPassword.title", description: "pages.forgotPassword.description", sitemap: false },
  // L'adresse de ces deux pages porte l'adresse e-mail de la personne.
  "/verification": { title: "pages.verification.title", description: "pages.verification.description", sitemap: false, index: false },
  "/reinitialiser-mot-de-passe": {
    title: "pages.resetPassword.title",
    description: "pages.resetPassword.description",
    sitemap: false,
    index: false,
  },
} as const satisfies Record<`/${string}`, StaticPage>;

export type StaticPagePath = keyof typeof staticPages;

/**
 * Pages qu'aucun moteur ne doit garder : elles reçoivent l'en-tête X-Robots-Tag, en plus de leurs
 * métadonnées. Chemins internes ; tout ce qui est en dessous est compris.
 */
export const noIndexPaths = [
  "/dashboard",
  "/admin",
  "/planter",
  "/verification",
  "/reinitialiser-mot-de-passe",
  "/hors-ligne",
] as const;

/** Zones que robots.txt ferme, avec et sans préfixe de langue. */
export const closedAreas = ["/dashboard", "/admin"] as const;

/** Profils par fichier du plan du site : PostgREST ne rend pas plus de 1000 lignes à la fois. */
export const SITEMAP_PROFILES_PER_FILE = 1000;

/** Image montrée quand une adresse du site est partagée. Une par langue : elle porte le slogan. */
export const shareImage = { width: 1200, height: 630 } as const;
export const shareImagePath = (locale: string): `/${string}` => `/images/partage-${locale === "en" ? "en" : "fr"}.jpg`;

/** Code de langue attendu par Open Graph. */
export const openGraphLocales: Record<string, string> = { fr: "fr_FR", en: "en_US", ar: "ar_AR" };
