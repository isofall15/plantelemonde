import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { fetchCities, fetchPlaces } from "@/lib/map/client";
import { MOVE_DELAY_MS } from "@/lib/map/loader";
import { matchCountries, MIN_QUERY_LENGTH } from "@/lib/map/search";
import type { CityMatch, Place } from "@/lib/map/types";
import type { CountryOption } from "@/services/plantations/reference-lists";

type PlacesState =
  | { status: "idle" }
  | { status: "searching" }
  | { status: "error" }
  | { status: "found"; places: readonly Place[] };

const noCities: readonly CityMatch[] = [];

/**
 * La recherche de la carte. Pendant la frappe : les pays de la liste locale et les villes déjà
 * plantées. Le service de géocodage, lui, n'est interrogé que lorsque la recherche est validée.
 */
export function useMapSearch(countries: readonly CountryOption[], locale: string) {
  const [query, setQuery] = useState("");
  const [cities, setCities] = useState<{ query: string; found: readonly CityMatch[] }>({ query: "", found: noCities });
  const [places, setPlaces] = useState<PlacesState>({ status: "idle" });
  const request = useRef<AbortController | null>(null);
  const term = query.trim();

  useEffect(() => {
    if (term.length < MIN_QUERY_LENGTH) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchCities(term, controller.signal).then(
        (found) => setCities({ query: term, found }),
        // Les villes sont un confort : sans elles, restent les pays et la recherche de lieu.
        () => {},
      );
    }, MOVE_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term]);

  useEffect(() => () => request.current?.abort(), []);

  const type = useCallback((value: string) => {
    request.current?.abort();
    setQuery(value);
    setPlaces({ status: "idle" });
  }, []);

  const submit = useCallback(() => {
    if (term.length < MIN_QUERY_LENGTH) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setPlaces({ status: "searching" });
    fetchPlaces(term, locale, controller.signal).then(
      (found) => setPlaces({ status: "found", places: found }),
      () => {
        if (!controller.signal.aborted) setPlaces({ status: "error" });
      },
    );
  }, [term, locale]);

  return {
    query,
    type,
    submit,
    places,
    countries: useMemo(() => matchCountries(term, countries), [term, countries]),
    cities: cities.query === term ? cities.found : noCities,
  };
}
