import type { Feature } from "./features";

type NavigationEntry = {
  /** Clé du libellé, dans l'espace de noms `nav`. */
  key: string;
  /** Chemin interne : next-intl le traduit dans la langue de la page. */
  href: string;
  /** L'entrée n'apparaît que si cette fonctionnalité est activée. */
  feature?: Feature;
};

// Entrées de la navigation de bureau, dans l'ordre d'affichage.
export const mainNavigation = [
  { key: "plant", href: "/planter" },
  { key: "map", href: "/carte" },
  { key: "gallery", href: "/galerie" },
  { key: "statistics", href: "/statistiques" },
  { key: "about", href: "/a-propos" },
  { key: "partners", href: "/partenaires" },
  { key: "contact", href: "/contact" },
  { key: "marketplace", href: "/marketplace", feature: "marketplace" },
] as const satisfies readonly NavigationEntry[];

// Entrées déjà présentes dans la barre du bas sur téléphone : le menu ne les montre que sur tablette.
export const quickNavigation = [
  { key: "home", href: "/" },
  { key: "plant", href: "/planter" },
  { key: "map", href: "/carte" },
  { key: "gallery", href: "/galerie" },
] as const satisfies readonly NavigationEntry[];

// Entrées secondaires du menu hamburger.
export const secondaryNavigation = [
  { key: "statistics", href: "/statistiques" },
  { key: "about", href: "/a-propos" },
  { key: "news", href: "/actualites" },
  { key: "partners", href: "/partenaires" },
  { key: "contact", href: "/contact" },
  { key: "marketplace", href: "/marketplace", feature: "marketplace" },
] as const satisfies readonly NavigationEntry[];

export const accountNavigation = [
  { key: "login", href: "/connexion" },
  { key: "signup", href: "/inscription" },
] as const satisfies readonly NavigationEntry[];

export const legalNavigation = [
  { key: "legalNotice", href: "/mentions-legales" },
  { key: "privacy", href: "/politique-de-confidentialite" },
] as const satisfies readonly NavigationEntry[];

export const DONATE_HREF = "/sponsoring";

/** Ancre du contenu principal, visée par le lien d'évitement. Chaque page la porte sur son `<main>`. */
export const MAIN_CONTENT_ID = "contenu";
