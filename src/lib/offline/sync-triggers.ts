// Quand envoyer la file depuis une page : à l'ouverture, au retour du réseau, au retour sur
// l'application, puis après l'attente demandée par l'essai précédent. Le code d'envoi n'est chargé
// que s'il reste quelque chose à envoyer.

import { subscribeOutbox, unsentCount } from "./events";

/** Jamais deux essais programmés plus rapprochés que cela. */
export const MIN_RETRY_MS = 5_000;
/** Après un arbre gardé alors que le téléphone se dit connecté. */
export const QUEUED_RETRY_MS = 30_000;

export type SyncTriggers = {
  /** Envoie maintenant ce qui peut l'être. */
  run(): Promise<void>;
  stop(): void;
};

export function startSyncTriggers(
  load: () => Promise<Pick<typeof import("./sync"), "syncOutbox">> = () => import("./sync"),
): SyncTriggers {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let known = unsentCount();
  let stopped = false;

  const schedule = (delay: number) => {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(() => void run(), Math.max(MIN_RETRY_MS, delay));
  };

  async function run(): Promise<void> {
    if (stopped || unsentCount() === 0 || !navigator.onLine) return;
    try {
      const { syncOutbox } = await load();
      const { retryAt } = await syncOutbox();
      if (retryAt !== null) schedule(retryAt - Date.now());
    } catch {
      // Base locale refusée ou code pas encore gardé : le prochain déclencheur réessaiera.
    }
  }

  const resume = () => void run();
  const visible = () => {
    if (document.visibilityState === "visible") void run();
  };
  window.addEventListener("online", resume);
  document.addEventListener("visibilitychange", visible);
  const unsubscribe = subscribeOutbox(() => {
    const count = unsentCount();
    if (count > known && navigator.onLine) schedule(QUEUED_RETRY_MS);
    known = count;
  });
  void run();

  return {
    run,
    stop() {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", visible);
      unsubscribe();
    },
  };
}
