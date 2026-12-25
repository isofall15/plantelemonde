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
  /** Durée pendant laquelle un mot de passe confirmé permet les actions sensibles. */
  confirmationSeconds: 10 * 60,
  /** Lignes au plus dans un export CSV. */
  exportRows: 1000,
  /** Durée du cache des chiffres du tableau de bord. */
  figuresSeconds: 60,
} as const;

/** Ce que la vue d'ensemble de l'espace personnel montre au plus. */
export const dashboardLimits = {
  latestPlantations: 3,
  notifications: 10,
} as const;

/**
 * Dons. Les montants sont en unités entières de la devise. Les bornes sont vérifiées par le serveur,
 * qui calcule seul le montant demandé à SasPay.
 */
export const donationLimits = {
  currencies: {
    XOF: { presets: [2000, 5000, 10000, 25000, 50000], suggested: 10000, min: 500, max: 2_000_000 },
    USD: { presets: [5, 10, 25, 50, 100], suggested: 25, min: 2, max: 5000 },
  },
  nameMax: 120,
  /** Francs CFA pour un dollar : hors de ces bornes, un montant converti part « à vérifier ». */
  xofPerUsd: { min: 450, max: 750 },
  /** Dons ouverts par la même adresse e-mail. La limite par adresse IP est dans route-policy.ts. */
  perEmail: { max: 10, windowSeconds: 3600 },
  /** Durée de la page de paiement ouverte chez SasPay, en secondes. */
  sessionSeconds: 2 * 3600,
  /** Durée du lien signé vers un reçu, en secondes. */
  receiptLinkSeconds: 30 * 24 * 3600,
  /** Attente minimale entre deux interrogations de SasPay pour un même don, en secondes. */
  recheckSeconds: 5,
  /** Page de retour : interrogations du serveur, en millisecondes, puis arrêt. */
  pollMs: 3000,
  pollTries: 20,
  /** Dons affichés par page dans « mes dons ». */
  pageSize: 20,
} as const;
