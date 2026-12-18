import { describe, expect, it, vi } from "vitest";

import { countryBounds } from "@/constants/country-bounds";
import { mapLimits } from "@/constants/map";
import { dataSaverEnabled, isWeakConnection, readChoice, saveChoice, STORAGE_KEY } from "@/lib/utils/data-saver";
import { activeFilters, filterQuery, noFilters, readFilters, writeFilters } from "@/lib/map/filters";
import { cellSize, contains, gridBox, paddedBox } from "@/lib/map/grid";
import { markerSize, markersOf, treesInView } from "@/lib/map/markers";
import { matchCountries } from "@/lib/map/search";
import type { Box, MapView } from "@/lib/map/types";
import { mapViewQuerySchema } from "@/lib/validations/map";

describe("niveau d'agrégation selon le zoom", () => {
  it.each([
    [2, 22.5],
    [3, 11.25],
    [5, 2.8125],
    [8, 0.3515625],
    [12, 0.02197265625],
  ])("au zoom %i, une cellule fait %f degré(s)", (zoom, size) => {
    expect(cellSize(zoom)).toBe(size);
  });

  it("chaque niveau de zoom divise la cellule par deux", () => {
    for (let zoom = 3; zoom <= mapLimits.maxZoom; zoom++) expect(cellSize(zoom) * 2).toBe(cellSize(zoom - 1));
  });
});

describe("emprise à demander", () => {
  const screen: Box = [-17.53, 14.61, -16.98, 15.02];

  it("contient ce que l'écran montre, calée sur la grille", () => {
    const box = gridBox(screen, 8);
    const size = cellSize(8);

    expect(contains(box, screen)).toBe(true);
    expect((box[0] + 180) / size).toBe(Math.round((box[0] + 180) / size));
    expect((box[1] + 90) / size).toBe(Math.round((box[1] + 90) / size));
    expect((box[2] + 180) / size).toBe(Math.round((box[2] + 180) / size));
    expect((box[3] + 90) / size).toBe(Math.round((box[3] + 90) / size));
  });

  it("la marge ajoute une cellule de chaque côté", () => {
    const [west, south, east, north] = gridBox(screen, 8);
    const size = cellSize(8);

    expect(paddedBox(screen, 8)).toEqual([west - size, south - size, east + size, north + size]);
  });

  it("deux écrans dans les mêmes cellules demandent la même chose", () => {
    const nudged: Box = [screen[0] + 0.001, screen[1] + 0.001, screen[2] + 0.001, screen[3] + 0.001];

    expect(paddedBox(nudged, 8)).toEqual(paddedBox(screen, 8));
  });

  it.each([
    ["un écran plus large que le monde", [-240, -120, 240, 120], 2, [-180, -90, 180, 90]],
    ["un écran qui dépasse à l'ouest", [-200, 0, -170, 20], 2, [-180, -22.5, -135, 45]],
    ["un écran entièrement hors du monde", [190, 95, 250, 120], 2, [-180, -90, 180, 90]],
  ] as const)("%s reste dans le monde", (_name, viewport, zoom, expected) => {
    expect(paddedBox(viewport, zoom)).toEqual(expected);
  });

  it("ne dépasse jamais ce que le serveur accepte à ce zoom", () => {
    for (let zoom = mapLimits.minZoom; zoom <= mapLimits.maxZoom; zoom++) {
      const box = paddedBox([-179, -84, 179, 84], zoom);
      const query = { bbox: box.map((side) => String(Number(side.toFixed(9)))).join(","), zoom: String(zoom) };
      expect(mapViewQuerySchema.safeParse(query).success, `zoom ${zoom}`).toBe(true);
    }
  });

  it("contains compare les quatre côtés", () => {
    expect(contains([0, 0, 10, 10], [0, 0, 10, 10])).toBe(true);
    expect(contains([0, 0, 10, 10], [-1, 0, 10, 10])).toBe(false);
    expect(contains([0, 0, 10, 10], [0, -1, 10, 10])).toBe(false);
    expect(contains([0, 0, 10, 10], [0, 0, 11, 10])).toBe(false);
    expect(contains([0, 0, 10, 10], [0, 0, 10, 11])).toBe(false);
  });
});

describe("détection du mode économie de données", () => {
  it.each([
    [{ saveData: true }, true],
    [{ effectiveType: "2g" }, true],
    [{ effectiveType: "slow-2g" }, true],
    [{ effectiveType: "3g" }, false],
    [{ effectiveType: "4g", saveData: false }, false],
    [{}, false],
    [null, false],
    [undefined, false],
  ])("connexion %o → %s", (connection, weak) => {
    expect(isWeakConnection(connection)).toBe(weak);
  });

  it.each([
    [null, { saveData: true }, true],
    [null, { effectiveType: "4g" }, false],
    [false, { saveData: true }, false],
    [true, { effectiveType: "4g" }, true],
  ])("choix %s, connexion %o → %s", (choice, connection, enabled) => {
    expect(dataSaverEnabled(choice, connection)).toBe(enabled);
  });

  it.each([
    ["on", true],
    ["off", false],
    ["autre", null],
    [null, null],
  ])("« %s » en mémoire se lit %s", (stored, choice) => {
    expect(readChoice(() => ({ getItem: () => stored }))).toBe(choice);
  });

  it.each([
    [true, "on"],
    [false, "off"],
  ])("le choix %s est mémorisé « %s »", (enabled, stored) => {
    const setItem = vi.fn();
    saveChoice(() => ({ setItem }), enabled);
    expect(setItem).toHaveBeenCalledWith(STORAGE_KEY, stored);
  });

  it("un navigateur qui refuse le stockage ne casse rien", () => {
    const refused = () => {
      throw new DOMException("refusé", "SecurityError");
    };

    expect(readChoice(refused)).toBeNull();
    expect(() => saveChoice(refused, true)).not.toThrow();
  });
});

describe("filtres dans l'adresse", () => {
  it("lit les quatre filtres", () => {
    expect(readFilters("?country=SN&continent=AF&tree=12&recent=1")).toEqual({
      country: "SN",
      continent: "AF",
      tree: 12,
      recent: true,
    });
  });

  it.each(["", "?country=senegal&continent=ZZ&tree=baobab&recent=oui", "?tree=0", "?tree=99999", "?country=sn"])(
    "ignore ce qui est illisible : « %s »",
    (search) => {
      expect(readFilters(search)).toEqual(noFilters);
    },
  );

  it("écrit les filtres choisis et garde les autres paramètres", () => {
    expect(writeFilters("?utm_source=flyer&country=FR", { ...noFilters, tree: 3, recent: true })).toBe(
      "?utm_source=flyer&tree=3&recent=1",
    );
  });

  it("sans filtre ni autre paramètre, l'adresse est nue", () => {
    expect(writeFilters("?country=SN&recent=1", noFilters)).toBe("");
  });

  it("ce qui est écrit se relit", () => {
    const filters = { country: "BR", continent: "SA", tree: 7, recent: false };

    expect(readFilters(writeFilters("", filters))).toEqual(filters);
  });

  it("donne toujours le même texte pour la même sélection", () => {
    expect(filterQuery({ recent: true, tree: 3, continent: "AF", country: "SN" })).toBe(
      filterQuery({ country: "SN", continent: "AF", tree: 3, recent: true }),
    );
  });

  it.each([
    [noFilters, 0],
    [{ ...noFilters, recent: true }, 1],
    [{ country: "SN", continent: "AF", tree: 3, recent: true }, 4],
  ])("compte les filtres posés", (filters, count) => {
    expect(activeFilters(filters)).toBe(count);
  });
});

describe("marqueurs", () => {
  it("rien tant qu'il n'y a pas de réponse", () => {
    expect(markersOf(null)).toEqual([]);
  });

  it("un marqueur par groupe", () => {
    const view: MapView = { mode: "cells", total: 15, items: [[-16.7, 12.9, 12], [2.3, 48.8, 3]], latest: [] };

    expect(markersOf(view)).toEqual([
      { key: "group:-16.7:12.9:12", kind: "group", longitude: -16.7, latitude: 12.9, trees: 12 },
      { key: "group:2.3:48.8:3", kind: "group", longitude: 2.3, latitude: 48.8, trees: 3 },
    ]);
  });

  it("les arbres à la même position publique partagent un marqueur, dans l'ordre reçu", () => {
    const view: MapView = {
      mode: "points",
      total: 3,
      items: [
        ["a", -16.74, 12.92],
        ["b", -16.7, 12.9],
        ["c", -16.74, 12.92],
      ],
      latest: [],
    };

    expect(markersOf(view)).toEqual([
      { key: "trees:a,c", kind: "trees", longitude: -16.74, latitude: 12.92, ids: ["a", "c"] },
      { key: "trees:b", kind: "trees", longitude: -16.7, latitude: 12.9, ids: ["b"] },
    ]);
  });

  it.each([
    [1, "small"],
    [9, "small"],
    [10, "medium"],
    [99, "medium"],
    [100, "large"],
    [250_000, "large"],
  ] as const)("%i arbres : marqueur %s", (trees, size) => {
    expect(markerSize(trees)).toBe(size);
  });
});

describe("arbres dans la zone affichée", () => {
  const screen: Box = [-17, 12, -16, 13];

  it("ne compte que les groupes dont le centre est à l'écran", () => {
    const view: MapView = { mode: "cells", total: 20, items: [[-16.5, 12.5, 12], [-15, 12.5, 8]], latest: [] };

    expect(treesInView(view, screen)).toBe(12);
  });

  it("ne compte que les points à l'écran", () => {
    const view: MapView = {
      mode: "points",
      total: 3,
      items: [["a", -16.5, 12.5], ["b", -16.5, 13.5], ["c", -18, 12.5]],
      latest: [],
    };

    expect(treesInView(view, screen)).toBe(1);
  });

  it("quand tous les points n'ont pas été renvoyés, c'est le total", () => {
    const view: MapView = { mode: "points", total: 900, items: [["a", -16.5, 12.5]], latest: [] };

    expect(treesInView(view, screen)).toBe(900);
  });
});

describe("recherche d'un pays", () => {
  const countries = [
    { code: "BR", name: "Brésil" },
    { code: "GN", name: "Guinée" },
    { code: "GQ", name: "Guinée équatoriale" },
    { code: "GW", name: "Guinée-Bissau" },
    { code: "PG", name: "Papouasie-Nouvelle-Guinée" },
    { code: "SN", name: "Sénégal" },
  ];

  it("sans tenir compte des accents ni des majuscules", () => {
    expect(matchCountries("seneg", countries)).toEqual([{ code: "SN", name: "Sénégal" }]);
    expect(matchCountries("BRÉS", countries)).toEqual([{ code: "BR", name: "Brésil" }]);
  });

  it("ceux qui commencent par la recherche d'abord", () => {
    expect(matchCountries("guinee", countries).map(({ code }) => code)).toEqual(["GN", "GQ", "GW", "PG"]);
  });

  it("pas plus que la limite", () => {
    expect(matchCountries("guinee", countries, 2)).toHaveLength(2);
  });

  it.each(["", " ", "s", "xyz"])("« %s » ne trouve rien", (query) => {
    expect(matchCountries(query, countries)).toEqual([]);
  });
});

describe("emprises des pays", () => {
  const boxes = Object.entries(countryBounds);

  it("les 249 pays et territoires du référentiel en ont une", () => {
    expect(boxes).toHaveLength(249);
  });

  it("chacune est une emprise valide", () => {
    for (const [code, box] of boxes) {
      const [west, south, east, north] = box!;
      expect(west >= -180 && east <= 180 && west < east && south >= -90 && north <= 90 && south < north, code).toBe(true);
    }
  });

  it.each([
    ["SN", -16.74, 12.92],
    ["FR", 2.35, 48.86],
    ["US", -98, 39],
    ["ID", 106.8, -6.2],
    ["MA", -7.6, 33.6],
  ])("%s contient un point connu du pays", (code, longitude, latitude) => {
    expect(contains(countryBounds[code]!, [longitude, latitude, longitude, latitude])).toBe(true);
  });
});
