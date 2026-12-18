import { useCallback, useMemo, useSyncExternalStore } from "react";

/**
 * Fabrique le hook d'un jeu de filtres tenu dans l'adresse de la page. L'entrée d'historique est
 * remplacée et non ajoutée : « retour » quitte la page, il ne défait pas les filtres un à un.
 * `read` lit les filtres d'une partie `?…` d'adresse, `write` la réécrit (en gardant les autres
 * paramètres).
 */
export function createUrlFilters<T>(
  read: (search: string) => T,
  write: (search: string, filters: T) => string,
): () => [T, (filters: T) => void] {
  const listeners = new Set<() => void>();

  function subscribe(onChange: () => void) {
    listeners.add(onChange);
    window.addEventListener("popstate", onChange);
    return () => {
      listeners.delete(onChange);
      window.removeEventListener("popstate", onChange);
    };
  }

  return function useUrlFilters() {
    const search = useSyncExternalStore(
      subscribe,
      () => window.location.search,
      () => "",
    );
    const filters = useMemo(() => read(search), [search]);
    const change = useCallback((next: T) => {
      const { pathname, search: current, hash } = window.location;
      window.history.replaceState(null, "", `${pathname}${write(current, next)}${hash}`);
      for (const listener of listeners) listener();
    }, []);
    return [filters, change];
  };
}
