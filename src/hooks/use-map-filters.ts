import { readFilters, writeFilters } from "@/lib/map/filters";

import { createUrlFilters } from "./use-url-filters";

/** Les filtres de la carte, tenus dans l'adresse de la page. */
export const useMapFilters = createUrlFilters(readFilters, writeFilters);
