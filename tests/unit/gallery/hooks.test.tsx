// Les filtres tenus dans l'adresse : lus, écrits sans ajouter d'entrée à l'historique, partagés entre
// les composants et relus quand le navigateur revient en arrière.
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { useGalleryFilters } from "@/hooks/use-gallery-filters";
import { useMapFilters } from "@/hooks/use-map-filters";
import { noFilters } from "@/lib/gallery/filters";

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("useGalleryFilters", () => {
  it("lit les filtres de l'adresse", () => {
    window.history.replaceState(null, "", "/fr/galerie?country=SN&sort=old");

    const { result } = renderHook(() => useGalleryFilters());

    expect(result.current[0]).toEqual({ ...noFilters, country: "SN", sort: "old" });
  });

  it("écrit les filtres dans l'adresse, en gardant le reste, sans nouvelle entrée d'historique", () => {
    window.history.replaceState(null, "", "/fr/galerie?utm=x#haut");
    const length = window.history.length;
    const { result } = renderHook(() => useGalleryFilters());

    act(() => result.current[1]({ ...noFilters, tree: 4 }));

    expect(window.location.pathname + window.location.search + window.location.hash).toBe("/fr/galerie?utm=x&tree=4#haut");
    expect(window.history.length).toBe(length);
    expect(result.current[0]).toEqual({ ...noFilters, tree: 4 });
  });

  it("efface les filtres : l'adresse n'a plus de paramètre de galerie", () => {
    window.history.replaceState(null, "", "/fr/galerie?country=SN&q=baobab&utm=x");
    const { result } = renderHook(() => useGalleryFilters());

    act(() => result.current[1](noFilters));

    expect(window.location.search).toBe("?utm=x");
  });

  it("met à jour tous les composants qui les lisent", () => {
    const first = renderHook(() => useGalleryFilters());
    const second = renderHook(() => useGalleryFilters());

    act(() => first.result.current[1]({ ...noFilters, country: "FR" }));

    expect(second.result.current[0].country).toBe("FR");
  });

  it("relit l'adresse quand le navigateur revient en arrière", () => {
    window.history.replaceState(null, "", "/fr/galerie?country=SN");
    const { result } = renderHook(() => useGalleryFilters());

    act(() => {
      window.history.replaceState(null, "", "/fr/galerie");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(result.current[0]).toEqual(noFilters);
  });

  it("garde le même objet tant que l'adresse ne change pas", () => {
    window.history.replaceState(null, "", "/fr/galerie?country=SN");
    const { result, rerender } = renderHook(() => useGalleryFilters());
    const before = result.current[0];

    rerender();

    expect(result.current[0]).toBe(before);
  });

  it("ne confond pas les filtres de la galerie et ceux de la carte : chaque hook a ses propres abonnés", () => {
    window.history.replaceState(null, "", "/fr/carte?country=SN");
    const map = renderHook(() => useMapFilters());

    expect(map.result.current[0]).toMatchObject({ country: "SN" });
  });
});
