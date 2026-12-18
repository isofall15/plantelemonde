// Ce qui change dans la file est dit aux autres onglets et aux pages ouvertes, même quand c'est
// le Service Worker qui envoie.

const CHANNEL = "ptm-outbox";
const EVENT = "ptm:outbox";
/** Nombre d'arbres pas encore envoyés, lisible sans ouvrir la base. */
const FLAG = "ptm:outbox";

export function unsentCount(): number {
  try {
    return Number(window.localStorage.getItem(FLAG)) || 0;
  } catch {
    return 0;
  }
}

export function rememberUnsent(count: number): void {
  try {
    if (count > 0) window.localStorage.setItem(FLAG, String(count));
    else window.localStorage.removeItem(FLAG);
  } catch {
    // Stockage refusé, ou Service Worker : il n'a pas de localStorage.
  }
}

export function announceOutbox(count: number): void {
  if (typeof window !== "undefined") {
    rememberUnsent(count);
    window.dispatchEvent(new CustomEvent(EVENT, { detail: count }));
  }
  if (typeof BroadcastChannel === "function") {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage(count);
    channel.close();
  }
}

export function subscribeOutbox(listener: () => void): () => void {
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(CHANNEL) : null;
  if (channel) {
    channel.onmessage = (event: MessageEvent<number>) => {
      rememberUnsent(event.data);
      listener();
    };
  }
  window.addEventListener(EVENT, listener);
  return () => {
    channel?.close();
    window.removeEventListener(EVENT, listener);
  };
}
