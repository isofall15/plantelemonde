// L'emprise à demander pour ce que l'écran montre. Elle est calée sur la grille des groupes de la
// base : deux écrans voisins demandent la même chose, et un groupe n'est jamais coupé en deux.

import { mapLimits } from "@/constants/map";

import type { Box } from "./types";

/** Côté d'une cellule de la grille, en degrés : un quart de tuile, comme dans `plantations_in_bbox`. */
export function cellSize(zoom: number): number {
  return 360 / 2 ** zoom / 4;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function snapSide(start: number, end: number, size: number, limit: number, margin: number): [number, number] {
  let low = clamp(start, -limit, limit);
  let high = clamp(end, -limit, limit);
  // Un écran entièrement hors du monde : on demande le monde.
  if (low >= high) [low, high] = [-limit, limit];
  return [
    Math.max(-limit, (Math.floor((low + limit) / size) - margin) * size - limit),
    Math.min(limit, (Math.ceil((high + limit) / size) + margin) * size - limit),
  ];
}

function narrowed([start, end]: [number, number], widest: number): [number, number] {
  // Une marge d'un millionième de degré : les bords sont arrondis en partant dans l'adresse.
  const room = widest - 1e-6;
  if (end - start <= room) return [start, end];
  const middle = (start + end) / 2;
  return [middle - room / 2, middle + room / 2];
}

function snap(viewport: Box, zoom: number, margin: number): Box {
  const size = cellSize(zoom);
  const widest = (360 / 2 ** zoom) * mapLimits.maxSpanTiles;
  const [west, east] = narrowed(snapSide(viewport[0], viewport[2], size, 180, margin), widest);
  const [south, north] = narrowed(snapSide(viewport[1], viewport[3], size, 90, margin), widest);
  return [west, south, east, north];
}

/** Les cellules que l'écran touche. */
export function gridBox(viewport: Box, zoom: number): Box {
  return snap(viewport, zoom, 0);
}

/** Les mêmes, avec une cellule de marge tout autour : un petit déplacement ne coûtera rien. */
export function paddedBox(viewport: Box, zoom: number): Box {
  return snap(viewport, zoom, 1);
}

export function contains(outer: Box, inner: Box): boolean {
  return outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3];
}
