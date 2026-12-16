/**
 * La page /styleguide est un outil de travail : visible en développement, absente en production.
 * `STYLEGUIDE_ENABLED=1` l'inclut dans un build de production, pour les tests Playwright uniquement.
 * La valeur est lue au build : la page est générée statiquement.
 */
export function isStyleguideEnabled(env: {
  NODE_ENV?: string;
  STYLEGUIDE_ENABLED?: string;
}): boolean {
  return env.NODE_ENV !== "production" || env.STYLEGUIDE_ENABLED === "1";
}
