/**
 * Les boutiques et leur abonnement. Le navigateur s'en sert pour prévenir ; le serveur et la base
 * font respecter les limites.
 */
export const shopLimits = {
  /** Boutiques ouvertes par personne. La base l'applique (private.shops_derive). */
  perUser: 5,
  nameMin: 2,
  nameMax: 80,
  addressMin: 2,
  addressMax: 200,
  cityMax: 120,
  descriptionMax: 1000,
  /** Poids maximal d'un logo reçu, en octets. Celui du bucket `shop-logos`. */
  logoMaxBytes: 512 * 1024,
  /** Côté du carré enregistré, en pixels. */
  logoSize: 512,
  /** Paiements affichés par page dans le détail d'une boutique. */
  paymentsPageSize: 10,
} as const;

/**
 * 5 € par mois et par boutique. SasPay n'a pas l'euro : le prix est débité en francs CFA au taux
 * fixe de 655,957 F pour 1 € (D-116). La page de SasPay le convertit en dollars pour une carte.
 */
export const subscriptionPrice = { euroMinor: 500, amountMinor: 328_000, currency: "XOF" } as const;

export const subscriptionRules = {
  /** Durée de la page de paiement ouverte chez SasPay, en secondes. */
  sessionSeconds: 2 * 3600,
  /** À partir de ce nombre de jours avant l'échéance, l'écran avertit. */
  expiringSoonDays: 7,
  /** Page de retour : interrogations du serveur, en millisecondes, puis arrêt. */
  pollMs: 3000,
  pollTries: 20,
  /** Attente minimale entre deux interrogations de SasPay pour un même paiement, en secondes. */
  recheckSeconds: 5,
} as const;
