// Les filtres de la liste des produits, lus et écrits dans l'adresse de la page : un lien partagé
// montre la même sélection. Sans Zod : ce module part dans le navigateur, et le serveur revalide de
// toute façon.

import {
  CATEGORY_COUNT,
  currencyCodes,
  DEFAULT_CURRENCY,
  productLimits,
  productSorts,
  type ProductCurrency,
  type ProductSort,
} from "@/constants/products";

import { parsePrice } from "./price";

export type ProductFilterValues = {
  /** Texte cherché dans le nom et la description ; vide si la personne ne cherche rien. */
  q: string;
  category: number | null;
  country: string | null;
  /** Début d'un nom de ville. */
  city: string;
  currency: ProductCurrency | null;
  min: number | null;
  max: number | null;
  sort: ProductSort;
};

export const noProductFilters: ProductFilterValues = {
  q: "",
  category: null,
  country: null,
  city: "",
  currency: null,
  min: null,
  max: null,
  sort: "new",
};

/** Retire les espaces en trop et coupe à la longueur permise. */
export function cleanText(text: string, max: number): string {
  return Array.from(text.replace(/\s+/gu, " ").trim()).slice(0, max).join("");
}

/** Les filtres d'une adresse. Une valeur illisible est ignorée. */
export function readFilters(search: string): ProductFilterValues {
  const params = new URLSearchParams(search);
  const category = Number(params.get("category") ?? "");
  const country = params.get("country") ?? "";
  const currency = params.get("currency") ?? "";
  const sort = params.get("sort") ?? "";
  return {
    q: cleanText(params.get("q") ?? "", productLimits.searchMax),
    category: Number.isInteger(category) && category >= 1 && category <= CATEGORY_COUNT ? category : null,
    country: /^[A-Z]{2}$/.test(country) ? country : null,
    city: cleanText(params.get("city") ?? "", productLimits.cityMax),
    currency: currencyCodes.find((code) => code === currency) ?? null,
    min: parsePrice(params.get("min") ?? ""),
    max: parsePrice(params.get("max") ?? ""),
    sort: productSorts.find((value) => value === sort) ?? "new",
  };
}

/** Un montant ne se compare qu'à d'autres de la même monnaie. */
export function needsCurrency({ min, max, sort }: ProductFilterValues): boolean {
  return min !== null || max !== null || sort === "price_asc" || sort === "price_desc";
}

function applyTo(params: URLSearchParams, filters: ProductFilterValues) {
  const { q, category, country, city, min, max, sort } = filters;
  const currency = filters.currency ?? (needsCurrency(filters) ? DEFAULT_CURRENCY : null);
  const values = {
    q: cleanText(q, productLimits.searchMax) || null,
    category: category === null ? null : String(category),
    country,
    city: cleanText(city, productLimits.cityMax) || null,
    currency,
    min: min === null ? null : String(min),
    max: max === null ? null : String(max),
    // « Les plus récents » est le tri par défaut : il n'a pas à figurer dans l'adresse.
    sort: sort === "new" ? null : sort,
  };
  for (const [key, value] of Object.entries(values)) {
    if (value === null) params.delete(key);
    else params.set(key, value);
  }
  return params;
}

/** La même adresse avec ces filtres. Les autres paramètres sont gardés. Vide, ou commence par « ? ». */
export function writeFilters(search: string, filters: ProductFilterValues): string {
  const text = applyTo(new URLSearchParams(search), filters).toString();
  return text ? `?${text}` : "";
}

/** Les filtres seuls, en paramètres : toujours le même texte pour la même sélection. */
export function filterQuery(filters: ProductFilterValues): string {
  return applyTo(new URLSearchParams(), filters).toString();
}

/** Combien de filtres sont posés (le tri compte : il change ce que la personne voit). */
export function activeFilters(filters: ProductFilterValues): number {
  return [
    filters.q !== "",
    filters.category !== null,
    filters.country !== null,
    filters.city !== "",
    filters.currency !== null || filters.min !== null || filters.max !== null,
    filters.sort !== "new",
  ].filter(Boolean).length;
}

export function hasFilters(filters: ProductFilterValues): boolean {
  return activeFilters(filters) > 0;
}
