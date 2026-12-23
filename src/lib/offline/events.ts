// Ce qui change dans une file est dit aux autres onglets et aux pages ouvertes, même quand c'est le
// Service Worker qui envoie. Une file pour les arbres, une pour les messages.

/** Le nombre d'envois en attente est aussi gardé à part, lisible sans ouvrir la base. */
function queueSignals(channelName: string, eventName: string) {
  const count = (): number => {
    try {
      return Number(window.localStorage.getItem(eventName)) || 0;
    } catch {
      return 0;
    }
  };

  const remember = (value: number): void => {
    try {
      if (value > 0) window.localStorage.setItem(eventName, String(value));
      else window.localStorage.removeItem(eventName);
    } catch {
      // Stockage refusé, ou Service Worker : il n'a pas de localStorage.
    }
  };

  return {
    count,
    remember,
    announce(value: number): void {
      if (typeof window !== "undefined") {
        remember(value);
        window.dispatchEvent(new CustomEvent(eventName, { detail: value }));
      }
      if (typeof BroadcastChannel === "function") {
        const channel = new BroadcastChannel(channelName);
        channel.postMessage(value);
        channel.close();
      }
    },
    subscribe(listener: () => void): () => void {
      const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(channelName) : null;
      if (channel) {
        channel.onmessage = (event: MessageEvent<number>) => {
          remember(event.data);
          listener();
        };
      }
      window.addEventListener(eventName, listener);
      return () => {
        channel?.close();
        window.removeEventListener(eventName, listener);
      };
    },
  };
}

const trees = queueSignals("ptm-outbox", "ptm:outbox");
const messages = queueSignals("ptm-messages", "ptm:messages-queue");

/** Tout ce qui attend d'être envoyé : arbres et messages. */
export const unsentCount = (): number => trees.count() + messages.count();
export const unsentMessageCount = messages.count;

export const rememberUnsent = trees.remember;
export const announceOutbox = trees.announce;
export const announceMessageQueue = messages.announce;

/** Appelé au moindre changement d'une des deux files. */
export function subscribeOutbox(listener: () => void): () => void {
  const stop = [trees.subscribe(listener), messages.subscribe(listener)];
  return () => stop.forEach((unsubscribe) => unsubscribe());
}
