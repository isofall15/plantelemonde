// Ce qui décide quand interroger le serveur. Une requête part 300 ms après le dernier mouvement,
// annule la précédente, et ne part pas du tout si les cellules de l'écran sont déjà en mémoire.

import { filterQuery, type MapFilterValues } from "./filters";
import { contains, gridBox, paddedBox } from "./grid";
import type { Box, MapView } from "./types";

export const MOVE_DELAY_MS = 300;
const MAX_ENTRIES = 40;

export type ViewRequest = {
  viewport: Box;
  zoom: number;
  filters: MapFilterValues;
  /** Mode économie de données. */
  saver: boolean;
  /** Le réseau répond. Sinon, seule la mémoire sert. */
  online: boolean;
};

export type LoaderEvent = { status: "loading" } | { status: "error" } | { status: "ready"; view: MapView };

type Entry = { key: string; box: Box; view: MapView };

const format = (value: number) => String(Number(value.toFixed(9)));

/** Les paramètres de `GET /api/map/plantations` pour cette emprise. */
export function viewQuery(box: Box, zoom: number, filters: MapFilterValues, saver: boolean): string {
  const parts = [`bbox=${box.map(format).join(",")}`, `zoom=${zoom}`, filterQuery(filters), saver ? "saver=1" : ""];
  return parts.filter(Boolean).join("&");
}

/** Une réponse qui ne montre qu'une partie des arbres ne vaut pas pour une zone plus petite. */
const isComplete = (view: MapView) => view.mode === "cells" || view.total <= view.items.length;

type LoaderOptions = {
  load: (query: string, signal: AbortSignal) => Promise<MapView>;
  notify: (event: LoaderEvent) => void;
};

export function createViewLoader({ load, notify }: LoaderOptions) {
  const entries: Entry[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | null = null;

  function cancel() {
    clearTimeout(timer);
    controller?.abort();
    controller = null;
  }

  function remembered(key: string, viewport: Box, zoom: number): MapView | null {
    const needed = gridBox(viewport, zoom);
    const padded = paddedBox(viewport, zoom);
    const entry = entries.findLast(
      ({ key: other, box, view }) =>
        other === key && (isComplete(view) ? contains(box, needed) : box.every((side, index) => side === padded[index])),
    );
    return entry?.view ?? null;
  }

  async function fetchView(key: string, request: ViewRequest) {
    const box = paddedBox(request.viewport, request.zoom);
    const mine = new AbortController();
    controller = mine;
    try {
      const view = await load(viewQuery(box, request.zoom, request.filters, request.saver), mine.signal);
      if (mine.signal.aborted) return;
      entries.push({ key, box, view });
      if (entries.length > MAX_ENTRIES) entries.shift();
      notify({ status: "ready", view });
    } catch {
      if (!mine.signal.aborted) notify({ status: "error" });
    }
  }

  return {
    /** À appeler à chaque changement de ce que l'écran montre. */
    show(request: ViewRequest) {
      cancel();
      const key = `${request.zoom}|${request.saver ? "saver" : "full"}|${filterQuery(request.filters)}`;
      const view = remembered(key, request.viewport, request.zoom);
      if (view) return notify({ status: "ready", view });
      // Hors ligne, ce qui est affiché reste affiché.
      if (!request.online) return;

      notify({ status: "loading" });
      timer = setTimeout(() => void fetchView(key, request), MOVE_DELAY_MS);
    },
    dispose: cancel,
  };
}
