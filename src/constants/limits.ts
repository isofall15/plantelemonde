/**
 * Limites de la déclaration d'une plantation. Le navigateur peut s'en servir pour prévenir ;
 * c'est le serveur, ou la base, qui les fait respecter.
 */
export const plantationLimits = {
  /**
   * Déclarations par personne sur 24 heures glissantes. Une déclaration est un arbre (D-027) :
   * la limite laisse passer une belle journée de plantation, ou une semaine sans réseau envoyée
   * d'un coup, et arrête un robot. Elle est appliquée en base : changer cette valeur demande une
   * migration de `private.plantations_per_day()`, ce qu'un test d'intégration rappelle.
   */
  perDay: 50,
  /** Poids maximal d'une photo reçue, en octets. Celui du bucket `plantation-pending`. */
  photoMaxBytes: 2 * 1024 * 1024,
  /** Plus grand côté accepté, en pixels. La photo arrive déjà réduite par le navigateur. */
  photoMaxSide: 6000,
  /** Surface maximale acceptée, en pixels : un petit fichier peut se déplier en image géante. */
  photoMaxPixels: 25_000_000,
  /** Largeur de la miniature, en pixels. Une photo plus étroite n'est pas agrandie. */
  thumbnailWidth: 480,
  /** Largeur de la variante moyenne, en pixels. */
  mediumWidth: 960,
  /**
   * Distance, en kilomètres, entre le point déclaré et la position inscrite dans la photo
   * au-delà de laquelle la déclaration est signalée à la modération.
   */
  photoLocationToleranceKm: 50,
  /** Déclarations par page dans « mes plantations ». */
  pageSize: 20,
  /** Durée de validité de l'adresse d'une photo non publiée, en secondes. */
  signedUrlSeconds: 600,
} as const;

/** Limites de la photo de profil. Le poids est celui du bucket `avatars`. */
export const avatarLimits = {
  maxBytes: 512 * 1024,
  /** Côté du carré enregistré, en pixels. */
  size: 256,
} as const;

/** Ce que les écrans d'administration montrent au plus. */
export const adminLimits = {
  /** Lignes par page, dans la file de modération comme dans la liste des comptes. */
  pageSize: 20,
  latestActions: 10,
} as const;

/** Ce que la vue d'ensemble de l'espace personnel montre au plus. */
export const dashboardLimits = {
  latestPlantations: 3,
  notifications: 10,
} as const;
