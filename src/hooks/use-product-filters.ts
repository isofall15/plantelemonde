import { readFilters, writeFilters } from "@/lib/products/filters";

import { createUrlFilters } from "./use-url-filters";

/** Les filtres de la marketplace, tenus dans l'adresse de la page. */
export const useProductFilters = createUrlFilters(readFilters, writeFilters);
