"use client";

import { useMemo, useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

/**
 * Paramètres de l'URL, lus dans le navigateur : les pages d'authentification sont statiques.
 * `null` pendant le rendu serveur et jusqu'à l'hydratation, ce qui sert aussi à ne pas laisser
 * envoyer un formulaire avant que ses scripts soient prêts.
 */
export function usePageQuery(): URLSearchParams | null {
  const search = useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => null,
  );
  return useMemo(() => (search === null ? null : new URLSearchParams(search)), [search]);
}
