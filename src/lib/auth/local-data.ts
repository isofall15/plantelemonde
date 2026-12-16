// À appeler dans le navigateur après une déconnexion : sur un téléphone partagé, la personne
// suivante ne doit rien retrouver. Le choix de la langue (cookie) n'est pas touché.

const OWN_PREFIX = "ptm";

export async function clearLocalData(): Promise<void> {
  // Chaque étape est indépendante : un stockage refusé par le navigateur n'empêche pas les autres.
  const steps: (() => unknown)[] = [
    () => window.sessionStorage.clear(),
    () => {
      for (const key of Object.keys(window.localStorage)) {
        if (key.startsWith(OWN_PREFIX)) window.localStorage.removeItem(key);
      }
    },
    async () => {
      if (!("caches" in window)) return;
      const names = await window.caches.keys();
      await Promise.all(names.map((name) => window.caches.delete(name)));
    },
  ];

  await Promise.allSettled(steps.map(async (step) => step()));
}
