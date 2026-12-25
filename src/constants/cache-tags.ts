/**
 * Étiquettes du cache de Next.js. Une page publique qui lit ces données les porte ; le service
 * qui les change les revalide.
 */
export const cacheTags = {
  /** Compteurs des arbres approuvés : accueil, page des statistiques. */
  statistics: "statistics",
  /** Arbres approuvés montrés sur la carte et dans la galerie. */
  map: "map",
  /** Partenaires montrés sur l'accueil et sur leur page. */
  partners: "partners",
  /** Pages publiques des boutiques. */
  shops: "shops",
  /** Liste publique et fiches des produits (elles portent aussi l'étiquette des boutiques). */
  products: "products",
  /** Actualités, équipe et passages modifiables des pages publiques. */
  content: "content",
} as const;
