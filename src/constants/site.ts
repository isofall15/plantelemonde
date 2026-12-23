// Nom propre de la plateforme : il n'est pas traduit.
export const SITE_NAME = "PlanteleMonde";

// L’adresse officielle, quand aucune n’est réglée pour l’environnement (NEXT_PUBLIC_SITE_URL).
export const SITE_ORIGIN = "https://www.plantelemonde.com";

// Les trois parties du nom, pour le colorer comme sur le logo. Il s'écrit toujours en un seul mot.
export const SITE_NAME_PARTS = ["Plante", "le", "Monde"] as const;

// Titre de l'onglet d'une page : « %s » est remplacé par le titre de la page.
export const TITLE_TEMPLATE = `%s · ${SITE_NAME}`;

// Seule source des coordonnées de la plateforme. Le nom du pays est traduit à l'affichage,
// à partir de son code ISO 3166.
export const CONTACT = {
  email: "contact@plantelemonde.com",
  phone: "+221 77 133 14 82",
  places: ["Diannah", "Kafountine", "Ziguinchor"],
  countryCode: "SN",
} as const;

export type SocialLink = {
  /** Nom propre du réseau, affiché tel quel : « Facebook », « Instagram »… */
  name: string;
  url: `https://${string}`;
};

// Vide tant que le porteur de projet n'a pas fourni ses liens : rien ne s'affiche alors.
export const SOCIAL_LINKS: readonly SocialLink[] = [];

// Les personnes qui portent le projet : des noms propres, non traduits. Leurs rôles sont dans les
// fichiers de traduction (about). Aucune photo n'a été fournie : leurs initiales en tiennent lieu.
export const PEOPLE = [
  { key: "founder", name: "Ismaila FALL" },
  { key: "referent", name: "Ibrahima FALL" },
] as const;

// Date de la dernière mise à jour des pages légales.
export const LEGAL_UPDATED = "2026-12-18";
/** La politique de confidentialité a changé depuis, avec les commentaires et les réactions. */
export const PRIVACY_UPDATED = "2026-12-22";
