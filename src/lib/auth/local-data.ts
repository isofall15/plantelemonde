// À appeler dans le navigateur après une déconnexion : sur un téléphone partagé, la personne
// suivante ne doit rien retrouver. Le choix de la langue (cookie) n'est pas touché.

import { VISIT_SESSION_KEY } from "@/constants/visits";

const OWN_PREFIX = "ptm";

export async function clearLocalData(): Promise<void> {
  // Chaque étape est indépendante : un stockage refusé par le navigateur n'empêche pas les autres.
  const steps: (() => unknown)[] = [
    () => {
      // La visite en cours reste la même visite : son repère ne dit rien de la personne.
      const visit = window.sessionStorage.getItem(VISIT_SESSION_KEY);
      window.sessionStorage.clear();
      if (visit) window.sessionStorage.setItem(VISIT_SESSION_KEY, visit);
    },
    () => {
      for (const key of Object.keys(window.localStorage)) {
        if (key.startsWith(OWN_PREFIX)) window.localStorage.removeItem(key);
      }
    },
    async () => {
      if (!("caches" in window)) return;
      const names = await window.caches.keys();
      // Les pages « hors ligne » installées d'avance ne contiennent rien de personnel : sans elles,
      // le téléphone n'aurait plus de réponse sans réseau.
      const personal = names.filter((name) => !name.includes("precache"));
      await Promise.all(personal.map((name) => window.caches.delete(name)));
    },
    // La file des arbres à envoyer et la personne connue.
    async () => {
      if (!("indexedDB" in window)) return;
      const { deleteDatabase } = await import("@/lib/offline/db");
      await deleteDatabase();
    },
  ];

  await Promise.allSettled(steps.map(async (step) => step()));
}
