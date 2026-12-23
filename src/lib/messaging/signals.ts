// La cloche de l'en-tête tient la seule connexion en temps réel de la page. Elle dit ici aux écrans
// de messagerie qu'il y a du nouveau, et si le temps réel est branché.

/** Émis dans la page quand un message arrive ou part, sur n'importe quel appareil de la personne. */
export const MESSAGES_SIGNAL = "ptm:messages";

export const announceMessages = () => void window.dispatchEvent(new Event(MESSAGES_SIGNAL));

let live = false;
const listeners = new Set<() => void>();

export const realtimeStatus = {
  get: () => live,
  set(connected: boolean) {
    if (live === connected) return;
    live = connected;
    for (const listener of listeners) listener();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};
