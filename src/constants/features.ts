// Indicateurs de fonctionnalité, lus au build. Un module qui n'existe pas encore reste à `false` :
// ses liens sont masqués et ses pages répondent 404.
export type Feature = "marketplace";

export const features: Readonly<Record<Feature, boolean>> = {
  // Boutiques et produits : Prompts 22 et 23.
  marketplace: false,
};
