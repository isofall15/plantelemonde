import { useEffect, useState } from "react";

import { fetchCountries, fetchTreeTypes } from "@/lib/map/client";
import type { CountryOption, TreeTypeOption } from "@/services/plantations/reference-lists";

export type MapReferences = {
  countries: readonly CountryOption[];
  /** Nom de chaque continent, par code. */
  continents: Readonly<Record<string, string>>;
  trees: readonly TreeTypeOption[];
};

const none: MapReferences = { countries: [], continents: {}, trees: [] };

/**
 * Les noms des pays, des continents et des types d'arbres, pour les filtres et les fiches. Sans
 * réseau, la carte marche quand même : les listes restent vides.
 */
export function useMapReferences(locale: string, enabled = true): MapReferences {
  const [references, setReferences] = useState(none);

  useEffect(() => {
    // La galerie ne les demande qu'à l'ouverture des filtres : deux requêtes de moins pour qui ne filtre pas.
    if (!enabled) return;
    const controller = new AbortController();
    Promise.all([fetchCountries(locale, controller.signal), fetchTreeTypes(locale, controller.signal)]).then(
      ([{ countries, continents }, trees]) => setReferences({ countries, continents, trees }),
      () => {},
    );
    return () => controller.abort();
  }, [locale, enabled]);

  return references;
}
