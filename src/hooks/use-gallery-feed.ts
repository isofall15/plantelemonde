import { useCallback, useEffect, useRef, useState } from "react";

import { fetchGallery } from "@/lib/gallery/client";
import type { GalleryCard } from "@/lib/gallery/types";

export type FeedStatus = "idle" | "loading" | "error";

type Options = {
  locale: string;
  /** Les filtres, déjà écrits en paramètres (`filterQuery`). Vide : la page du serveur suffit. */
  query: string;
  /** Seulement pour la liste d'arbres d'un profil. */
  planter?: string | undefined;
  /** Le curseur qui suit la page dessinée par le serveur, `null` s'il n'y a rien après. */
  serverCursor: string | null;
};

type State = {
  query: string;
  /** Les cartes chargées par le navigateur : à la suite de celles du serveur, ou à leur place. */
  cards: GalleryCard[];
  cursor: string | null;
  /** « loading » ne vaut que pour un « Voir plus » : la première page d'une sélection est « idle » et non `loaded`. */
  status: FeedStatus;
  /** Faux tant que la première page de ces filtres n'est pas arrivée. */
  loaded: boolean;
  /** Combien de cartes le dernier chargement a ajoutées : pour l'annoncer. */
  added: number;
};

const start = (query: string, serverCursor: string | null): State => ({
  query,
  cards: [],
  cursor: query === "" ? serverCursor : null,
  status: "idle",
  // Sans filtre, la première page est celle du serveur.
  loaded: query === "",
  added: 0,
});

/**
 * Ce que la galerie montre en plus de la page du serveur : la première page d'une sélection, puis
 * chaque « Voir plus ». Une réponse qui arrive après un changement de filtres est jetée, et une
 * seule requête part à la fois.
 */
export function useGalleryFeed({ locale, query, planter, serverCursor }: Options) {
  const [state, setState] = useState(() => start(query, serverCursor));
  const controller = useRef<AbortController | null>(null);

  // Nouveaux filtres : on repart de zéro. Recalculé pendant l'affichage, pour ne jamais montrer
  // les cartes de l'ancienne sélection sous la nouvelle.
  if (state.query !== query) setState(start(query, serverCursor));

  // Demande une page ; l'état ne change qu'à l'arrivée de la réponse, ou de l'erreur.
  const request = useCallback(
    (cursor: string | null) => {
      controller.current?.abort();
      const own = new AbortController();
      controller.current = own;

      return fetchGallery({ query, locale, planter, cursor, signal: own.signal }).then(
        (page) => {
          if (own.signal.aborted) return;
          setState((current) => ({
            ...current,
            cards: [...current.cards, ...page.items],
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
    [query, locale, planter],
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
