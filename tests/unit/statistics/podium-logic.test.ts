// Les places du podium : qui monte où, les ex æquo, les places libres, et ce qui doit le rafraîchir.
import { describe, expect, it } from "vitest";

import { isPodium, PODIUM_SIZE, podiumPlaces, podiumSignature, type PodiumPlanter } from "@/lib/statistics/podium";

const planter = (name: string, trees: number): PodiumPlanter => ({ id: `id-${name}`, name, avatar: null, trees });

describe("podiumPlaces", () => {
  it("rend trois places dans l'ordre du classement, avec leur rang", () => {
    const places = podiumPlaces([planter("Awa", 9), planter("Binta", 5), planter("Cheikh", 2)]);

    expect(places.map(({ position, rank, planter: who }) => [position, rank, who?.name])).toEqual([
      [1, 1, "Awa"],
      [2, 2, "Binta"],
      [3, 3, "Cheikh"],
    ]);
  });

  it("les ex æquo partagent leur rang, et le suivant garde sa place", () => {
    const ranks = (trees: number[]) => podiumPlaces(trees.map((count, index) => planter(String(index), count))).map((place) => place.rank);

    expect(ranks([4, 4, 1])).toEqual([1, 1, 3]);
    expect(ranks([7, 2, 2])).toEqual([1, 2, 2]);
    expect(ranks([1, 1, 1])).toEqual([1, 1, 1]);
  });

  it("garde une place libre pour chaque planteur manquant", () => {
    expect(podiumPlaces([planter("Awa", 1)]).map((place) => [place.rank, place.planter?.name ?? null])).toEqual([
      [1, "Awa"],
      [2, null],
      [3, null],
    ]);
    expect(podiumPlaces([])).toHaveLength(PODIUM_SIZE);
  });

  it("ne garde que les trois premiers", () => {
    const places = podiumPlaces([planter("A", 4), planter("B", 3), planter("C", 2), planter("D", 1)]);

    expect(places.map((place) => place.planter?.name)).toEqual(["A", "B", "C"]);
  });
});

describe("podiumSignature", () => {
  const before = [planter("Awa", 9), planter("Binta", 5)];

  it("ne change pas quand rien de montré ne change", () => {
    expect(podiumSignature(before.map((entry) => ({ ...entry })))).toBe(podiumSignature(before));
  });

  it.each([
    ["un nombre d'arbres", [planter("Awa", 10), planter("Binta", 5)]],
    ["l'ordre", [planter("Binta", 5), planter("Awa", 9)]],
    ["un nom", [{ ...planter("Awa", 9), name: "Awa D." }, planter("Binta", 5)]],
    ["une photo", [{ ...planter("Awa", 9), avatar: "https://x.test/a.webp" }, planter("Binta", 5)]],
    ["un arrivant", [...before, planter("Cheikh", 1)]],
  ])("change avec %s", (_, after) => {
    expect(podiumSignature(after)).not.toBe(podiumSignature(before));
  });
});

describe("isPodium", () => {
  it("reconnaît la réponse attendue, et elle seule", () => {
    expect(isPodium([planter("Awa", 1)])).toBe(true);
    expect(isPodium([])).toBe(true);
    for (const wrong of [null, {}, "x", [null], [{ id: "a" }], [{ id: "a", name: "b", avatar: 1, trees: 2 }]]) {
      expect(isPodium(wrong)).toBe(false);
    }
  });
});
