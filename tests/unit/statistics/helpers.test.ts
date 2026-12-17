// Calculs des statistiques : périodes, pourcentages, échelles des graphiques, formatage localisé.
import { describe, expect, it } from "vitest";

import { periodLabel, periods } from "@/lib/statistics/periods";
import { areaPath, axisMax, linePath, plot } from "@/lib/statistics/scale";
import { formatShare, shareOf } from "@/lib/statistics/shares";
import { formatNumber } from "@/lib/utils/format";

const nbsp = " ";

describe("périodes", () => {
  it("il y en a trois : jour, semaine, mois", () => {
    expect(periods).toEqual(["day", "week", "month"]);
  });

  it.each([
    ["2026-12-16", "day", "fr", "16 déc."],
    ["2026-12-16", "day", "en", "Dec 16"],
    ["2026-12-14", "week", "fr", "14 déc."],
    ["2026-12-14", "week", "en", "Dec 14"],
    ["2026-12-01", "month", "fr", "déc. 2026"],
    ["2026-12-01", "month", "en", "Dec 2026"],
    ["2026-01-01", "month", "fr", "janv. 2026"],
  ] as const)("%s, par %s, en %s : « %s »", (start, period, locale, expected) => {
    expect(periodLabel(start, period, locale).replaceAll(nbsp, " ")).toBe(expected);
  });

  it("le jour ne dépend pas du fuseau de la machine", () => {
    expect(periodLabel("2026-03-01", "day", "en")).toContain("1");
    expect(periodLabel("2026-03-01", "day", "en")).toContain("Mar");
  });
});

describe("formatage localisé", () => {
  it.each([
    [1_234_567, "fr", `1${nbsp}234${nbsp}567`],
    [1_234_567, "en", "1,234,567"],
    [0, "fr", "0"],
    [999, "en", "999"],
  ])("%i en %s", (value, locale, expected) => {
    expect(formatNumber(value, locale)).toBe(expected);
  });
});

describe("parts", () => {
  it.each([
    [25, 100, 0.25],
    [1, 3, 1 / 3],
    [0, 100, 0],
    [5, 0, 0],
    [-2, 100, 0],
    [120, 100, 1],
  ])("%i sur %i", (value, total, expected) => {
    expect(shareOf(value, total)).toBeCloseTo(expected);
  });

  it.each([
    [0.42, "fr", `42${nbsp}%`],
    [0.42, "en", "42%"],
    [0.555, "en", "56%"],
    [0, "en", "0%"],
    [1, "fr", `100${nbsp}%`],
    [0.01, "en", "1%"],
  ])("%f en %s s'affiche « %s »", (share, locale, expected) => {
    expect(formatShare(share, locale)).toBe(expected);
  });

  it("une part réelle mais minuscule ne s'affiche pas « 0 % »", () => {
    expect(formatShare(0.0004, "fr")).toBe(`<${nbsp}1${nbsp}%`);
    expect(formatShare(0.0099, "en")).toBe(`<${nbsp}1%`);
  });

  it("une part presque entière ne s'affiche pas « 100 % »", () => {
    expect(formatShare(0.999, "en")).toBe("99%");
    expect(formatShare(0.995, "fr")).toBe(`99${nbsp}%`);
  });
});

describe("échelles des graphiques", () => {
  it.each([
    [0, 1],
    [1, 1],
    [2, 2],
    [3, 5],
    [5, 5],
    [7, 10],
    [10, 10],
    [11, 20],
    [49, 50],
    [51, 100],
    [999, 1000],
    [1001, 2000],
    [480_000, 500_000],
  ])("pour un maximum de %i, l'axe monte à %i", (value, expected) => {
    expect(axisMax(value)).toBe(expected);
  });

  it("répartit les points sur toute la largeur, zéro en bas et le haut de l'axe en haut", () => {
    expect(plot([0, 5, 10], 10, 100, 40)).toEqual([
      { x: 0, y: 40 },
      { x: 50, y: 20 },
      { x: 100, y: 0 },
    ]);
  });

  it("place une valeur seule au milieu", () => {
    expect(plot([4], 5, 100, 50)).toEqual([{ x: 50, y: 10 }]);
  });

  it("arrondit au centième, pour un SVG court", () => {
    expect(plot([1, 1, 1, 1], 3, 100, 10).map((point) => point.x)).toEqual([0, 33.33, 66.67, 100]);
  });

  it("sans valeur, il n'y a rien à tracer", () => {
    expect(plot([], 1, 100, 40)).toEqual([]);
    expect(linePath([])).toBe("");
    expect(areaPath([], 40)).toBe("");
  });

  it("écrit la courbe et la surface sous la courbe", () => {
    const points = plot([0, 10], 10, 100, 40);
    expect(linePath(points)).toBe("M0 40L100 0");
    expect(areaPath(points, 40)).toBe("M0 40L100 0L100 40L0 40Z");
  });
});
