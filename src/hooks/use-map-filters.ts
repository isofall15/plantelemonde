import { useCallback, useMemo, useSyncExternalStore } from "react";

import { readFilters, writeFilters, type MapFilterValues } from "@/lib/map/filters";

const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("popstate", onChange);
  };
}

/**
 * Les filtres de la carte, tenus dans l'adresse de la page. L'entrée d'historique est remplacée et
 * non ajoutée : « retour » quitte la carte, il ne défait pas les filtres un à un.
 */
export function useMapFilters(): [MapFilterValues, (filters: MapFilterValues) => void] {
  const search = useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => "",
  );
  const filters = useMemo(() => readFilters(search), [search]);
  const change = useCallback((next: MapFilterValues) => {
    const { pathname, search: current, hash } = window.location;
    window.history.replaceState(null, "", `${pathname}${writeFilters(current, next)}${hash}`);
    for (const listener of listeners) listener();
  }, []);
  return [filters, change];
}
