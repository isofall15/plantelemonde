// Statistiques de visite : ce qui est compté, et sous quel nom. Aucun import : lu par le navigateur
// comme par le serveur.

/**
 * Les pages publiques comptées, par leur chemin interne (src/i18n/routing.ts). Une page absente n'est
 * pas comptée. Les fiches d'un même genre sont réunies : on sait qu'un profil a été vu, pas lequel.
 */
export const countedPages = {
  "/": "home",
  "/planter": "plant",
  "/carte": "map",
  "/galerie": "gallery",
  "/galerie/page/[page]": "gallery",
  "/galerie/arbre/[id]": "tree",
  "/statistiques": "statistics",
  "/statistiques/pays/[page]": "statistics",
  "/a-propos": "about",
  "/actualites": "news",
  "/actualites/page/[page]": "news",
  "/actualites/[slug]": "article",
  "/partenaires": "partners",
  "/contact": "contact",
  "/sponsoring": "donate",
  "/marketplace": "marketplace",
  "/marketplace/[id]": "product",
  "/boutique/[id]": "shop",
  "/profil/[id]": "profile",
  "/inscription": "signup",
  "/connexion": "login",
  "/mentions-legales": "legal",
  "/politique-de-confidentialite": "privacy",
} as const;

export type CountedPage = (typeof countedPages)[keyof typeof countedPages];

/** D'où vient une visite. `direct` : adresse tapée, favori, ou lien ouvert depuis une application. */
export const visitSources = [
  "direct",
  "google",
  "bing",
  "search",
  "facebook",
  "instagram",
  "whatsapp",
  "youtube",
  "tiktok",
  "x",
  "linkedin",
  "other",
] as const;
export type VisitSource = (typeof visitSources)[number];

export const visitDevices = ["phone", "computer"] as const;
export type VisitDevice = (typeof visitDevices)[number];

/** Pays inconnu : la clé d'un code ISO réservé à cet usage. */
export const UNKNOWN_COUNTRY = "ZZ";

/** Les périodes proposées, en jours. */
export const visitPeriods = ["7", "30", "90"] as const;
export type VisitPeriod = (typeof visitPeriods)[number];

/** Nombre de lignes montrées dans chaque répartition. */
export const VISIT_RANKING_SIZE = 10;

export const VISIT_ENDPOINT = "/api/visits";
/**
 * Mémoire du navigateur : une visite en cours, et le dernier jour compté sur cet appareil.
 * Sans le préfixe « ptm » : ces repères concernent le téléphone, la déconnexion ne les efface pas,
 * sans quoi il serait compté une seconde fois.
 */
export const VISIT_SESSION_KEY = "visit:open";
export const VISIT_DAY_KEY = "visit:day";
