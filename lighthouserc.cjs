// Lighthouse CI, profil mobile par défaut (réseau et processeur simulés). Les rapports restent sur la
// machine : rien n'est envoyé à un service extérieur. La catégorie « PWA » n'existe plus dans
// Lighthouse ; l'installabilité est vérifiée par tests/e2e/pwa.spec.ts (docs/DECISIONS.md, D-080).
const port = 3300;
const pages = ["/fr", "/fr/galerie", "/fr/carte", "/fr/statistiques", "/fr/a-propos"];
const atLeast = (minScore) => ["error", { minScore, aggregationMethod: "median-run" }];
const thresholds = (performance) => ({
  "categories:performance": atLeast(performance),
  "categories:accessibility": atLeast(0.95),
  "categories:best-practices": atLeast(0.9),
  "categories:seo": atLeast(0.9),
});

module.exports = {
  ci: {
    collect: {
      startServerCommand: `node node_modules/next/dist/bin/next start -p ${port}`,
      startServerReadyPattern: "Ready",
      url: pages.map((page) => `http://localhost:${port}${page}`),
      numberOfRuns: 3,
      settings: { chromeFlags: "--headless=new --no-sandbox" },
    },
    // La carte a son propre seuil : elle est le plus grand élément de sa page, et ses scripts
    // occupent le processeur (docs/PERFORMANCE.md). La note de performance dépend de la machine.
    assert: {
      assertMatrix: [
        { matchingUrlPattern: "^(?!.*/carte$).*$", assertions: thresholds(0.8) },
        { matchingUrlPattern: "/carte$", assertions: thresholds(0.5) },
      ],
    },
    upload: { target: "filesystem", outputDir: ".lighthouseci/rapports" },
  },
};
