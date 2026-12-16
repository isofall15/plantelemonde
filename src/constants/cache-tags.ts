/**
 * Étiquettes du cache de Next.js. Une page publique qui lit ces données les porte ; le service
 * qui les change les revalide.
 */
export const cacheTags = {
  /** Compteurs des arbres approuvés : accueil, page des statistiques. */
  statistics: "statistics",
  /** Arbres approuvés montrés sur la carte et dans la galerie. */
  map: "map",
} as const;
