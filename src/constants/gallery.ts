// Réglages de la galerie et des profils publics.

export const galleryLimits = {
  /** Arbres par page, partout : galerie, pages numérotées, profil. */
  pageSize: 12,
  /**
   * Pages numérotées préparées pour les moteurs de recherche. Au-delà, les arbres plus anciens se
   * lisent avec « Voir plus » ou avec les filtres.
   */
  maxPages: 50,
  /** Longueur du message sur une carte, en caractères. Le reste est coupé à la fin d'un mot. */
  messageChars: 160,
  /** Longueur de la recherche, en caractères : les mêmes bornes qu'en base. */
  searchMin: 2,
  searchMax: 60,
  /** Au-delà de ce nombre de caractères, une biographie est coupée dans les métadonnées de la page. */
  descriptionChars: 160,
} as const;

/**
 * Cette image, dans la grille : une colonne sous 768 px, deux jusqu'à 1024 px, trois jusqu'à
 * 1280 px, quatre au-delà. Le navigateur choisit la miniature (480 px) ou la variante moyenne
 * (960 px) d'après cette largeur et la densité de l'écran. Les mêmes seuils que la grille.
 */
// Sur téléphone, la largeur annoncée est volontairement plus petite que la carte : à la densité
// 2 ou 3, le navigateur prend alors la photo de 480 px (≈ 26 Ko) au lieu de celle de 960 px
// (≈ 100 Ko). Voir docs/PERFORMANCE.md.
export const cardImageSizes = "(min-width: 1280px) 25vw, (min-width: 1024px) 33vw, (min-width: 768px) 50vw, 150px";

/** La photo d'une fiche d'arbre, seule dans sa colonne : même choix sur téléphone. */
export const sheetImageSizes = "(min-width: 768px) 672px, 150px";

/**
 * Poids que la première page de la galerie ne doit pas dépasser en images, au chargement et sans
 * défiler, en octets. Une photo miniature pèse de 30 à 60 Ko : de quoi en charger une dizaine.
 */
export const galleryImageBudgetBytes = 600 * 1024;
