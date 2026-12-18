import { readFilters, writeFilters } from "@/lib/gallery/filters";

import { createUrlFilters } from "./use-url-filters";

/** Les filtres de la galerie, tenus dans l'adresse de la page. */
export const useGalleryFilters = createUrlFilters(readFilters, writeFilters);
