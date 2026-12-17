import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { noFilters } from "@/lib/map/filters";
import { paddedBox } from "@/lib/map/grid";
import { createViewLoader, MOVE_DELAY_MS, viewQuery, type LoaderEvent, type ViewRequest } from "@/lib/map/loader";
import type { Box, MapView } from "@/lib/map/types";

const dakar: Box = [-17.6, 14.6, -17.3, 14.9];
const paris: Box = [2.2, 48.7, 2.5, 49];

const groups: MapView = { mode: "cells", total: 3, items: [[-17.4, 14.7, 3]], latest: [] };

function request(changes: Partial<ViewRequest> = {}): ViewRequest {
  return { viewport: dakar, zoom: 10, filters: noFilters, saver: false, online: true, ...changes };
}

let events: LoaderEvent[];
let calls: { query: string; signal: AbortSignal }[];
let answer: (query: string, signal: AbortSignal) => Promise<MapView>;
let loader: ReturnType<typeof createViewLoader>;

beforeEach(() => {
  vi.useFakeTimers();
  events = [];
  calls = [];
  answer = async () => groups;
  loader = createViewLoader({
    load: (query, signal) => {
      calls.push({ query, signal });
      return answer(query, signal);
    },
    notify: (event) => events.push(event),
  });
});

afterEach(() => {
  loader.dispose();
  vi.useRealTimers();
});

const settle = () => vi.advanceTimersByTimeAsync(MOVE_DELAY_MS);

describe("anti-rebond", () => {
  it("rien ne part avant 300 ms", async () => {
    loader.show(request());
    await vi.advanceTimersByTimeAsync(MOVE_DELAY_MS - 1);
    expect(calls).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(1);
  });

  it("une rafale de mouvements ne donne qu'une requête, pour le dernier", async () => {
    for (let step = 0; step < 8; step++) {
      loader.show(request({ viewport: [step * 3, 10, step * 3 + 0.3, 10.3] }));
      await vi.advanceTimersByTimeAsync(100);
    }
    await settle();

    expect(calls).toHaveLength(1);
    expect(calls[0]!.query).toBe(viewQuery(paddedBox([21, 10, 21.3, 10.3], 10), 10, noFilters, false));
  });

  it("annonce le chargement tout de suite, puis le résultat", async () => {
    loader.show(request());
    expect(events).toEqual([{ status: "loading" }]);

    await settle();
    expect(events).toEqual([{ status: "loading" }, { status: "ready", view: groups }]);
  });

  it("quitter la page avant la fin du délai n'envoie rien", async () => {
    loader.show(request());
    loader.dispose();
    await settle();

    expect(calls).toHaveLength(0);
  });
});

describe("annulation", () => {
  it("un nouveau mouvement annule la requête en cours, dont la réponse est ignorée", async () => {
    let finish: (view: MapView) => void = () => {};
    answer = () => new Promise((resolve) => (finish = resolve));
    loader.show(request());
    await settle();
    expect(calls[0]!.signal.aborted).toBe(false);

    loader.show(request({ viewport: paris }));
    expect(calls[0]!.signal.aborted).toBe(true);

    events = [];
    finish(groups);
    await vi.advanceTimersByTimeAsync(0);
    expect(events).toEqual([]);
  });

  it("l'échec d'une requête annulée n'est pas une erreur", async () => {
    let fail: (error: Error) => void = () => {};
    answer = () => new Promise((_resolve, reject) => (fail = reject));
    loader.show(request());
    await settle();

    loader.dispose();
    events = [];
    fail(new DOMException("annulée", "AbortError"));
    await vi.advanceTimersByTimeAsync(0);
    expect(events).toEqual([]);
  });

  it("l'échec d'une requête courante est signalé", async () => {
    answer = async () => {
      throw new Error("500");
    };
    loader.show(request());
    await settle();

    expect(events.at(-1)).toEqual({ status: "error" });
  });

  it("après un échec, la même zone est redemandée", async () => {
    answer = async () => {
      throw new Error("500");
    };
    loader.show(request());
    await settle();

    answer = async () => groups;
    loader.show(request());
    await settle();

    expect(calls).toHaveLength(2);
    expect(events.at(-1)).toEqual({ status: "ready", view: groups });
  });
});

describe("cache par cellule et par zoom", () => {
  beforeEach(async () => {
    loader.show(request());
    await settle();
    events = [];
    calls = [];
  });

  it("la même vue ne redemande rien et répond sans attendre", () => {
    loader.show(request());

    expect(events).toEqual([{ status: "ready", view: groups }]);
    expect(calls).toHaveLength(0);
  });

  it("un petit déplacement, dans la marge déjà chargée, non plus", async () => {
    loader.show(request({ viewport: [dakar[0] + 0.05, dakar[1] + 0.05, dakar[2] + 0.05, dakar[3] + 0.05] }));
    await settle();

    expect(calls).toHaveLength(0);
  });

  it("revenir sur une zone déjà vue ne redemande rien", async () => {
    loader.show(request({ viewport: paris }));
    await settle();
    expect(calls).toHaveLength(1);

    loader.show(request());
    await settle();
    expect(calls).toHaveLength(1);
  });

  it.each([
    ["une autre zone", { viewport: paris }],
    ["un autre zoom", { zoom: 11 }],
    ["d'autres filtres", { filters: { ...noFilters, recent: true } }],
    ["le mode économie de données", { saver: true }],
  ])("%s redemande", async (_name, changes) => {
    loader.show(request(changes));
    await settle();

    expect(calls).toHaveLength(1);
  });

  it("au-delà de quarante zones, la plus ancienne est oubliée", async () => {
    for (let index = 0; index < 40; index++) {
      loader.show(request({ viewport: [index * 4 - 160, 30, index * 4 - 159.8, 30.2] }));
      await settle();
    }
    calls = [];

    loader.show(request());
    await settle();
    expect(calls).toHaveLength(1);
  });
});

describe("réponses incomplètes", () => {
  const wide: Box = [-17.6, 14.6, -17.45, 14.75];
  const truncated: MapView = {
    mode: "points",
    total: 900,
    items: [["a", -17.5, 14.7]],
    latest: [],
  };

  beforeEach(async () => {
    answer = async () => truncated;
    loader.show(request({ viewport: wide, zoom: 13 }));
    await settle();
    calls = [];
  });

  it("valent pour la même zone", async () => {
    loader.show(request({ viewport: wide, zoom: 13 }));
    await settle();

    expect(calls).toHaveLength(0);
  });

  it("ne valent pas pour une partie de la zone : d'autres arbres peuvent s'y trouver", async () => {
    loader.show(request({ viewport: [-17.55, 14.65, -17.53, 14.67], zoom: 13 }));
    await settle();

    expect(calls).toHaveLength(1);
  });
});

describe("hors ligne", () => {
  it("rien ne part, et ce qui est affiché n'est pas remplacé", async () => {
    loader.show(request({ online: false }));
    await settle();

    expect(calls).toHaveLength(0);
    expect(events).toEqual([]);
  });

  it("une zone déjà vue reste disponible", async () => {
    loader.show(request());
    await settle();
    events = [];

    loader.show(request({ online: false }));

    expect(events).toEqual([{ status: "ready", view: groups }]);
  });
});

describe("adresse demandée", () => {
  it("emprise et zoom", () => {
    expect(viewQuery([-22.5, 0, 0, 22.5], 4, noFilters, false)).toBe("bbox=-22.5,0,0,22.5&zoom=4");
  });

  it("filtres et mode économie de données", () => {
    expect(viewQuery([-1, -1, 1, 1], 8, { country: "SN", continent: "AF", tree: 3, recent: true }, true)).toBe(
      "bbox=-1,-1,1,1&zoom=8&country=SN&continent=AF&tree=3&recent=1&saver=1",
    );
  });

  it("jamais de notation scientifique ni de bruit de calcul", () => {
    expect(viewQuery([2.8e-14, -0.1 - 0.2, 0.1 + 0.2, 1], 8, noFilters, false)).toBe("bbox=0,-0.3,0.3,1&zoom=8");
  });
});
