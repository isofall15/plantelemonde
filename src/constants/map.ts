// Réglages de la carte mondiale. Ce fichier est aussi lu par next.config.ts, pour la politique de
// sécurité du contenu : aucun import par alias ici.

/**
 * Fond de carte. Changer de fournisseur, c'est changer ce bloc et rien d'autre : l'adresse des
 * tuiles, les origines que la CSP autorise et l'attribution que le fournisseur impose.
 *
 * Les tuiles d'openstreetmap.org sont offertes par une fondation, pour un trafic modéré : un
 * fournisseur dédié sera à choisir avant un fort trafic (docs/DECISIONS.md, D-058).
 */
export const tileProvider = {
  url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  origins: ["https://tile.openstreetmap.org", "https://*.tile.openstreetmap.org"],
  maxNativeZoom: 19,
  attribution: { label: "OpenStreetMap", href: "https://www.openstreetmap.org/copyright" },
} as const;

/**
 * Recherche d'un lieu. Appelée par notre serveur seulement, sur une recherche validée par le
 * visiteur : la politique de Nominatim interdit la saisie assistée et dépasser une requête par
 * seconde (docs/DECISIONS.md, D-058).
 */
export const geocoder = {
  url: "https://nominatim.openstreetmap.org/search",
  maxResults: 5,
  timeoutMs: 6_000,
} as const;

export const mapLimits = {
  minZoom: 2,
  maxZoom: 18,
  /** À partir de ce zoom, les arbres sont montrés un par un. Le même seuil qu'en base. */
  pointZoom: 12,
  maxResults: 300,
  /** Plafond en mode économie de données. */
  saverMaxResults: 100,
  /** Largeur maximale d'une emprise demandée, en tuiles de 256 px. La même règle qu'en base. */
  maxSpanTiles: 32,
} as const;

/** Les codes de la table `continents`. */
export const continentCodes = ["AF", "AN", "AS", "EU", "NA", "OC", "SA"] as const;

/** Vue d'ouverture : l'Afrique de l'Ouest au milieu, le monde autour. */
export const initialView = { latitude: 14, longitude: -10, zoom: 3 } as const;
