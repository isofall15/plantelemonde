// L'appel du navigateur à la route de la galerie.

import type { GalleryPage } from "./types";

export class GalleryRequestError extends Error {
  constructor(readonly status: number) {
    super(`requête de la galerie refusée (${status})`);
    this.name = "GalleryRequestError";
  }
}

type Options = {
  /** Les filtres, déjà écrits en paramètres (`filterQuery`). */
  query: string;
  locale: string;
  /** Seulement pour la liste d'un profil. */
  planter?: string | undefined;
  cursor?: string | null | undefined;
  signal?: AbortSignal | undefined;
};

/** Une page de la galerie. Rend une erreur `GalleryRequestError` si le serveur refuse. */
export async function fetchGallery({ query, locale, planter, cursor, signal }: Options): Promise<GalleryPage> {
  const params = new URLSearchParams(query);
  params.set("locale", locale);
  if (planter) params.set("planter", planter);
  if (cursor) params.set("cursor", cursor);

  const response = await fetch(`/api/gallery?${params}`, { signal, headers: { Accept: "application/json" } });
  if (!response.ok) throw new GalleryRequestError(response.status);
  return ((await response.json()) as { data: GalleryPage }).data;
}
