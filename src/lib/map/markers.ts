// Ce que la carte dessine à partir d'une réponse du serveur.

import type { Box, MapView } from "./types";

export type MapMarker = { key: string; longitude: number; latitude: number } & (
  | { kind: "group"; trees: number }
  /** Un ou plusieurs arbres à la même position publique : la position est arrondie, ça arrive souvent. */
  | { kind: "trees"; ids: readonly string[] }
);

export function markersOf(view: MapView | null): MapMarker[] {
  if (!view) return [];
  if (view.mode === "cells") {
    return view.items.map(([longitude, latitude, trees]) => ({
      key: `group:${longitude}:${latitude}:${trees}`,
      kind: "group",
      longitude,
      latitude,
      trees,
    }));
  }

  const places = new Map<string, { longitude: number; latitude: number; ids: string[] }>();
  for (const [id, longitude, latitude] of view.items) {
    const place = places.get(`${longitude}:${latitude}`);
    if (place) place.ids.push(id);
    else places.set(`${longitude}:${latitude}`, { longitude, latitude, ids: [id] });
  }
  return [...places.values()].map(({ longitude, latitude, ids }) => ({
    key: `trees:${ids.join(",")}`,
    kind: "trees",
    longitude,
    latitude,
    ids,
  }));
}

export type MarkerSize = "small" | "medium" | "large";

export function markerSize(trees: number): MarkerSize {
  if (trees < 10) return "small";
  return trees < 100 ? "medium" : "large";
}

const inside = ([west, south, east, north]: Box, longitude: number, latitude: number) =>
  longitude >= west && longitude <= east && latitude >= south && latitude <= north;

/**
 * Le nombre d'arbres que l'écran montre. La réponse déborde un peu de l'écran : on ne compte que ce
 * qui est dedans, sauf quand tous les arbres n'ont pas été renvoyés.
 */
export function treesInView(view: MapView, viewport: Box): number {
  if (view.mode === "cells") {
    return view.items.reduce((sum, [longitude, latitude, trees]) => sum + (inside(viewport, longitude, latitude) ? trees : 0), 0);
  }
  if (view.total > view.items.length) return view.total;
  return view.items.filter(([, longitude, latitude]) => inside(viewport, longitude, latitude)).length;
}
