"use client";

import { useMemo, useSyncExternalStore } from "react";

function createStore(blob: Blob | null) {
  let url: string | null = null;
  return {
    subscribe: () => () => {
      if (url) URL.revokeObjectURL(url);
      url = null;
    },
    read: () => (blob ? (url ??= URL.createObjectURL(blob)) : null),
  };
}

/** Adresse `blob:` d'une image en mémoire, libérée quand l'image change ou que l'écran se ferme. */
export function useObjectUrl(blob: Blob | null): string | null {
  const store = useMemo(() => createStore(blob), [blob]);
  return useSyncExternalStore(store.subscribe, store.read, () => null);
}
