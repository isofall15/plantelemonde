// Les appels du navigateur aux routes de la carte, et la façon de dire un arbre à l'écran.
import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchCities, fetchCountries, fetchPlaces, fetchTree, fetchTreeTypes, fetchView, MapRequestError } from "@/lib/map/client";
import { placeAndDate, placeLabel, treeLabel } from "@/lib/map/labels";

afterEach(() => {
  vi.unstubAllGlobals();
});

function serve(status: number, data: unknown) {
  const fetcher = vi.fn<(path: string, init: RequestInit) => Promise<Response>>(async () => Response.json({ data }, { status }));
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

describe("appels à la carte", () => {
  const signal = new AbortController().signal;

  it.each([
    ["les arbres d'une emprise", () => fetchView("bbox=1,2,3,4&zoom=5", signal), "/api/map/plantations?bbox=1,2,3,4&zoom=5"],
    ["la fiche d'un arbre", () => fetchTree("abc"), "/api/map/plantations/abc"],
    ["les villes", () => fetchCities("saint louis"), "/api/map/cities?q=saint+louis"],
    ["les lieux", () => fetchPlaces("île & lac", "fr"), "/api/map/places?q=%C3%AEle+%26+lac&locale=fr"],
    ["les pays", () => fetchCountries("en"), "/api/references/countries?locale=en"],
    ["les types d'arbres", () => fetchTreeTypes("fr"), "/api/references/tree-types?locale=fr"],
  ])("demande %s à la bonne adresse, et rend les données", async (_name, call, path) => {
    const fetcher = serve(200, "réponse");

    await expect(call()).resolves.toBe("réponse");
    expect(fetcher.mock.calls[0]![0]).toBe(path);
  });

  it("un identifiant ne peut pas changer d'adresse", async () => {
    const fetcher = serve(200, null);

    await fetchTree("../cities?q=a");

    expect(fetcher.mock.calls[0]![0]).toBe("/api/map/plantations/..%2Fcities%3Fq%3Da");
  });

  it("transmet le signal d'annulation", async () => {
    const fetcher = serve(200, null);

    await fetchView("zoom=3", signal);

    expect(fetcher.mock.calls[0]![1].signal).toBe(signal);
  });

  it.each([404, 429, 500])("un statut %i est une erreur qui le porte", async (status) => {
    serve(status, null);

    const failure = fetchTree("abc");
    await expect(failure).rejects.toBeInstanceOf(MapRequestError);
    await expect(failure).rejects.toMatchObject({ status });
  });
});

describe("noms affichés", () => {
  const trees = [{ id: 4, name: "Manguier" }] as const;
  const countries = [{ code: "SN", name: "Sénégal" }] as const;

  it.each([
    ["le nom saisi par le planteur", 4, "Fromager", "Fromager"],
    ["le nom du type connu", 4, null, "Manguier"],
    ["le mot de repli quand le type est inconnu", 99, null, "Arbre"],
  ])("un arbre porte %s", (_name, id, other, expected) => {
    expect(treeLabel(trees, id, other, "Arbre")).toBe(expected);
  });

  it.each([
    ["la ville et le pays de la liste", "SN", "Kafountine", "Kafountine, Sénégal"],
    ["le pays seul sans ville", "SN", null, "Sénégal"],
    ["le nom donné par le navigateur sans la liste", "ML", "Bamako", "Bamako, Mali"],
  ])("un lieu montre %s", (_name, code, city, expected) => {
    expect(placeLabel(countries, code, city, "fr")).toBe(expected);
  });

  it("un code que le navigateur ne sait pas nommer reste tel quel", () => {
    vi.spyOn(Intl.DisplayNames.prototype, "of").mockReturnValueOnce(undefined);

    expect(placeLabel([], "QQ", null, "fr")).toBe("QQ");
  });

  it("la date suit la langue", () => {
    expect(placeAndDate("Kafountine, Sénégal", "2026-12-12", "fr")).toBe("Kafountine, Sénégal · 12 décembre 2026");
    expect(placeAndDate("Kafountine, Senegal", "2026-12-12", "en")).toContain("December 12, 2026");
  });
});
