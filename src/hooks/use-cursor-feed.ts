import { useCallback, useEffect, useRef, useState } from "react";

export type FeedStatus = "idle" | "loading" | "error";

type Page<T> = { items: T[]; nextCursor: string | null };

type Options<T> = {
  /** Les filtres, déjà écrits en paramètres. Vide : la page du serveur suffit. */
  query: string;
  /** Le curseur qui suit la page dessinée par le serveur, `null` s'il n'y a rien après. */
  serverCursor: string | null;
  /** Demande une page. Stable tant que la sélection ne change pas (`useCallback`). */
  fetchPage: (cursor: string | null, signal: AbortSignal) => Promise<Page<T>>;
};

type State<T> = {
  query: string;
  /** Les éléments chargés par le navigateur : à la suite de ceux du serveur, ou à leur place. */
  items: T[];
  cursor: string | null;
  /** « loading » ne vaut que pour un « Voir plus » : la première page d'une sélection est « idle » et non `loaded`. */
  status: FeedStatus;
  /** Faux tant que la première page de ces filtres n'est pas arrivée. */
  loaded: boolean;
  /** Combien d'éléments le dernier chargement a ajoutés : pour l'annoncer. */
  added: number;
};

const start = <T>(query: string, serverCursor: string | null): State<T> => ({
  query,
  items: [],
  cursor: query === "" ? serverCursor : null,
  status: "idle",
  // Sans filtre, la première page est celle du serveur.
  loaded: query === "",
  added: 0,
});

/**
 * Ce qu'une liste filtrée montre en plus de la page du serveur : la première page d'une sélection,
 * puis chaque « Voir plus ». Une réponse qui arrive après un changement de filtres est jetée, et
 * une seule requête part à la fois.
 */
export function useCursorFeed<T>({ query, serverCursor, fetchPage }: Options<T>) {
  const [state, setState] = useState(() => start<T>(query, serverCursor));
  const controller = useRef<AbortController | null>(null);

  // Nouveaux filtres : on repart de zéro. Recalculé pendant l'affichage, pour ne jamais montrer
  // les éléments de l'ancienne sélection sous la nouvelle.
  if (state.query !== query) setState(start<T>(query, serverCursor));

  // Demande une page ; l'état ne change qu'à l'arrivée de la réponse, ou de l'erreur.
  const request = useCallback(
    (cursor: string | null) => {
      controller.current?.abort();
      const own = new AbortController();
      controller.current = own;

      return fetchPage(cursor, own.signal).then(
        (page) => {
          if (own.signal.aborted) return;
          setState((current) => ({
            ...current,
            items: [...current.items, ...page.items],
            cursor: page.nextCursor,
            status: "idle",
            loaded: true,
            added: page.items.length,
          }));
        },
        () => {
          if (!own.signal.aborted) setState((current) => ({ ...current, status: "error" }));
        },
      );
    },
    [fetchPage],
  );

  // La première page d'une sélection avec filtres. Le nettoyage abandonne la requête de l'ancienne.
  const waiting = !state.loaded && state.status === "idle";
  useEffect(() => {
    if (waiting) void request(null);
    return () => controller.current?.abort();
  }, [waiting, request]);

  const loadMore = useCallback(() => {
    if (state.status === "loading") return;
    // Après une erreur sur la première page, on revient en attente : l'effet la redemande.
    if (!state.loaded) {
      setState((current) => ({ ...current, status: "idle" }));
      return;
    }
    if (!state.cursor) return;
    setState((current) => ({ ...current, status: "loading" }));
    void request(state.cursor);
  }, [request, state.cursor, state.loaded, state.status]);

  return { ...state, loadMore, pending: waiting };
}
