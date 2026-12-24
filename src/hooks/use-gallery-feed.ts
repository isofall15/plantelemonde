import { useCallback } from "react";

import { fetchGallery } from "@/lib/gallery/client";

import { useCursorFeed, type FeedStatus } from "./use-cursor-feed";

export type { FeedStatus };

type Options = {
  locale: string;
  /** Les filtres, déjà écrits en paramètres (`filterQuery`). Vide : la page du serveur suffit. */
  query: string;
  /** Seulement pour la liste d'arbres d'un profil. */
  planter?: string | undefined;
  /** Le curseur qui suit la page dessinée par le serveur, `null` s'il n'y a rien après. */
  serverCursor: string | null;
};

/** La suite de la galerie, ou d'un profil, demandée à `/api/gallery`. */
export function useGalleryFeed({ locale, query, planter, serverCursor }: Options) {
  const fetchPage = useCallback(
    (cursor: string | null, signal: AbortSignal) => fetchGallery({ query, locale, planter, cursor, signal }),
    [query, locale, planter],
  );
  const { items, ...feed } = useCursorFeed({ query, serverCursor, fetchPage });
  return { ...feed, cards: items };
}
