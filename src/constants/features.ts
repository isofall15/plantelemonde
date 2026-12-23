// Indicateurs de fonctionnalité, lus au build. Un module qui n'existe pas encore reste à `false` :
// ses liens sont masqués et ses pages répondent 404.
export type Feature = "marketplace" | "social" | "messaging";

export const features: Readonly<Record<Feature, boolean>> = {
  // Boutiques et produits : Prompts 22 et 23.
  marketplace: false,
  // Commentaires, réactions, signalements et notifications (Prompt 19). Repasser à `false` puis
  // redéployer les retire du site, routes d'API comprises ; les données restent en base.
  social: true,
  // Messagerie privée (Prompt 20). Elle s'appuie sur la cloche et les signalements du réseau social :
  // ne pas l'activer sans lui.
  messaging: true,
};

/**
 * Moyens de paiement proposés. Un moyen que SasPay n'offre pas reste à `false` : il n'est ni affiché
 * ni simulé. Voir docs/PAYMENTS.md.
 */
export const paymentMethods = {
  mobileMoney: true,
  // Visa et Mastercard, en dollars uniquement chez SasPay.
  card: true,
  // PayPal n'est pas proposé par SasPay.
  paypal: false,
} as const;
