// Les appels du navigateur aux routes de la carte.

import type { CountryList, TreeTypeOption } from "@/services/plantations/reference-lists";

import type { CityMatch, MapTree, MapView, Place } from "./types";

export class MapRequestError extends Error {
  constructor(readonly status: number) {
    super(`requête de la carte refusée (${status})`);
    this.name = "MapRequestError";
  }
}

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal, headers: { Accept: "application/json" } });
  if (!response.ok) throw new MapRequestError(response.status);
  return ((await response.json()) as { data: T }).data;
}

export const fetchView = (query: string, signal: AbortSignal) => get<MapView>(`/api/map/plantations?${query}`, signal);

export const fetchTree = (id: string, signal?: AbortSignal) =>
  get<MapTree>(`/api/map/plantations/${encodeURIComponent(id)}`, signal);

export const fetchCities = (query: string, signal?: AbortSignal) =>
  get<readonly CityMatch[]>(`/api/map/cities?${new URLSearchParams({ q: query })}`, signal);

export const fetchPlaces = (query: string, locale: string, signal?: AbortSignal) =>
  get<readonly Place[]>(`/api/map/places?${new URLSearchParams({ q: query, locale })}`, signal);

export const fetchCountries = (locale: string, signal?: AbortSignal) =>
  get<CountryList>(`/api/references/countries?${new URLSearchParams({ locale })}`, signal);

export const fetchTreeTypes = (locale: string, signal?: AbortSignal) =>
  get<TreeTypeOption[]>(`/api/references/tree-types?${new URLSearchParams({ locale })}`, signal);
