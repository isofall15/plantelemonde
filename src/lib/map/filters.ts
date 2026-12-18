// Les filtres de la carte, lus et écrits dans l'adresse de la page : un lien partagé montre la même
// sélection. Sans Zod : ce module part dans le navigateur, et le serveur revalide de toute façon.

import { continentCodes } from "@/constants/map";

export type MapFilterValues = {
  country: string | null;
  continent: string | null;
  tree: number | null;
  recent: boolean;
};

export const noFilters: MapFilterValues = { country: null, continent: null, tree: null, recent: false };

const continents: readonly string[] = continentCodes;

/** Les filtres d'une adresse. Une valeur illisible est ignorée. */
export function readFilters(search: string): MapFilterValues {
  const params = new URLSearchParams(search);
  const country = params.get("country") ?? "";
  const continent = params.get("continent") ?? "";
  const tree = params.get("tree") ?? "";
  return {
    country: /^[A-Z]{2}$/.test(country) ? country : null,
    continent: continents.includes(continent) ? continent : null,
    tree: /^[1-9]\d{0,4}$/.test(tree) && Number(tree) <= 32_767 ? Number(tree) : null,
    recent: params.get("recent") === "1",
  };
}

function applyTo(params: URLSearchParams, { country, continent, tree, recent }: MapFilterValues) {
  const values = { country, continent, tree: tree === null ? null : String(tree), recent: recent ? "1" : null };
  for (const [key, value] of Object.entries(values)) {
    if (value === null) params.delete(key);
    else params.set(key, value);
  }
  return params;
}

/** La même adresse avec ces filtres. Les autres paramètres sont gardés. Vide, ou commence par « ? ». */
export function writeFilters(search: string, filters: MapFilterValues): string {
  const text = applyTo(new URLSearchParams(search), filters).toString();
  return text ? `?${text}` : "";
}

/** Les filtres seuls, en paramètres : toujours le même texte pour la même sélection. */
export function filterQuery(filters: MapFilterValues): string {
  return applyTo(new URLSearchParams(), filters).toString();
}

export function activeFilters(filters: MapFilterValues): number {
  return [filters.country !== null, filters.continent !== null, filters.tree !== null, filters.recent].filter(Boolean)
    .length;
}

/** Change de continent. Le pays choisi est gardé seulement s'il en fait partie. */
export function withContinent<T extends { continent: string | null; country: string | null }>(
  filters: T,
  continent: string | null,
  countries: readonly { code: string; continent: string }[],
): T {
  const keep = !continent || countries.some((country) => country.code === filters.country && country.continent === continent);
  return { ...filters, continent, country: keep ? filters.country : null };
}
