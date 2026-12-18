// Les budgets de performance, en un seul endroit : lus par scripts/check-bundle.mjs (sur le build)
// et par tests/performance/budgets.spec.ts (dans un navigateur, en « 3G lente »). Les mesures qui les
// justifient sont dans docs/PERFORMANCE.md. Aucun import : Node lit ce fichier tel quel.

const KB = 1024;

export const performanceBudget = {
  /** JavaScript initial d'une page publique, gzip, hors socle React + Next.js et hors carte. */
  initialScriptBytes: 100 * KB,
  /** La bibliothèque de carte et sa feuille de style, gzip : chargées à la demande seulement. */
  mapLibraryBytes: 52 * KB,
  /** La feuille de style d'une page, gzip. */
  styleBytes: 12 * KB,
  /** La police demandée d'avance : la graisse du texte courant, en alphabet latin. */
  preloadedFontBytes: 10 * KB,
  preloadedFontFiles: 1,

  // Ce qui suit se mesure dans le navigateur, en « 3G lente ».
  /** Plus grand élément affiché (LCP) : l'objectif, tenu par l'accueil (2,0 s). */
  lcpMs: 2_500,
  /**
   * La galerie vise le même objectif sans le tenir à coup sûr : mesurée entre 2,3 et 2,7 s, au temps
   * d'arrivée de sa première photo. Ce garde-fou empêche de reculer ; à ramener à `lcpMs`.
   */
  galleryLcpMs: 3_000,
  /** Décalages de mise en page cumulés (CLS). */
  cls: 0.1,
  /** Tout ce que l'accueil télécharge à la première visite, images comprises. */
  homeTotalBytes: 300 * KB,
  /** Tout ce que la galerie télécharge pour sa première page. */
  galleryTotalBytes: 500 * KB,
  /** La même galerie en économie de données. */
  gallerySaverTotalBytes: 450 * KB,
  /**
   * Délai pour que la première étape de l'assistant de plantation s'affiche. Il n'existe que dans le
   * navigateur (son brouillon s'y trouve) : il attend donc ses scripts, 260 Ko au total.
   */
  wizardReadyMs: 12_000,
} as const;
