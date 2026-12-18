// Les filtres de la galerie, lus et écrits dans l'adresse de la page : un lien partagé montre la
// même sélection. Sans Zod : ce module part dans le navigateur, et le serveur revalide de toute
// façon.

import { continentCodes } from "@/constants/map";
import { galleryLimits } from "@/constants/gallery";

export type GallerySort = "new" | "old";

export type GalleryFilterValues = {
  country: string | null;
  continent: string | null;
  tree: number | null;
  /** Début d'un nom d'espèce, de pays ou de ville ; vide si la personne ne cherche rien. */
  q: string;
  sort: GallerySort;
};

export const noFilters: GalleryFilterValues = { country: null, continent: null, tree: null, q: "", sort: "new" };

const continents: readonly string[] = continentCodes;

/** Retire les espaces en trop et coupe à la longueur permise. */
export function cleanSearch(text: string): string {
  return Array.from(text.replace(/\s+/gu, " ").trim()).slice(0, galleryLimits.searchMax).join("");
}

/** Une recherche trop courte ne part pas : la base la refuserait. */
export function isSearchable(text: string): boolean {
  return Array.from(cleanSearch(text)).length >= galleryLimits.searchMin;
}

/** Les filtres d'une adresse. Une valeur illisible est ignorée. */
export function readFilters(search: string): GalleryFilterValues {
  const params = new URLSearchParams(search);
  const country = params.get("country") ?? "";
  const continent = params.get("continent") ?? "";
  const tree = params.get("tree") ?? "";
  const q = cleanSearch(params.get("q") ?? "");
  return {
    country: /^[A-Z]{2}$/.test(country) ? country : null,
    continent: continents.includes(continent) ? continent : null,
    tree: /^[1-9]\d{0,4}$/.test(tree) && Number(tree) <= 32_767 ? Number(tree) : null,
    q: isSearchable(q) ? q : "",
    sort: params.get("sort") === "old" ? "old" : "new",
  };
}

function applyTo(params: URLSearchParams, { country, continent, tree, q, sort }: GalleryFilterValues) {
  const values = {
    country,
    continent,
    tree: tree === null ? null : String(tree),
    q: isSearchable(q) ? cleanSearch(q) : null,
    // « Les plus récentes » est le tri par défaut : il n'a pas à figurer dans l'adresse.
    sort: sort === "old" ? "old" : null,
  };
  for (const [key, value] of Object.entries(values)) {
    if (value === null) params.delete(key);
    else params.set(key, value);
  }
  return params;
}

/** La même adresse avec ces filtres. Les autres paramètres sont gardés. Vide, ou commence par « ? ». */
export function writeFilters(search: string, filters: GalleryFilterValues): string {
  const text = applyTo(new URLSearchParams(search), filters).toString();
  return text ? `?${text}` : "";
}

/** Les filtres seuls, en paramètres : toujours le même texte pour la même sélection. */
export function filterQuery(filters: GalleryFilterValues): string {
  return applyTo(new URLSearchParams(), filters).toString();
}

/** Combien de filtres sont posés (le tri compte : il change ce que la personne voit). */
export function activeFilters(filters: GalleryFilterValues): number {
  return [
    filters.country !== null,
    filters.continent !== null,
    filters.tree !== null,
    filters.q !== "",
    filters.sort !== "new",
  ].filter(Boolean).length;
}

export function hasFilters(filters: GalleryFilterValues): boolean {
  return activeFilters(filters) > 0;
}
