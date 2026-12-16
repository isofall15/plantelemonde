// @vitest-environment node
import { describe, expect, it } from "vitest";

import { formatBytes, formatCurrency, formatDate, formatNumber, listLanguages } from "@/lib/utils/format";

// U+00A0, l'espace insécable. Écrite en échappement pour rester visible dans le code.
const nbsp = " ";

describe("formatBytes", () => {
  it.each([
    [280 * 1024, "fr", /^280.ko$/],
    [280 * 1024, "en", /^280.kB$/],
    [4.24 * 1024 * 1024, "fr", /^4,2.Mo$/],
    [4.24 * 1024 * 1024, "en", /^4.2.MB$/],
    [1024 * 1024, "fr", /^1.Mo$/],
    [120, "fr", /^1.ko$/],
  ])("%d octets en %s", (bytes, locale, expected) => {
    expect(formatBytes(bytes, locale)).toMatch(expected);
  });
});

describe("formatNumber", () => {
  it.each([
    [1_234_567.5, "fr", `1${nbsp}234${nbsp}567,5`],
    [1_234_567.5, "en", "1,234,567.5"],
    [1000, "fr", `1${nbsp}000`],
    [1000, "en", "1,000"],
    [999, "fr", "999"],
    [0, "fr", "0"],
  ])("%d en %s donne %s", (value, locale, expected) => {
    expect(formatNumber(value, locale)).toBe(expected);
  });

  it("sépare les milliers en français par U+00A0, jamais par l'espace fine U+202F", () => {
    expect(formatNumber(12_345_678, "fr")).not.toContain(" ");
    expect(formatNumber(12_345_678, "fr")).not.toContain(" ");
  });

  it.each([
    ["fr", `25${nbsp}%`],
    ["en", "25%"],
  ])("accepte les options d'Intl : pourcentage en %s", (locale, expected) => {
    expect(formatNumber(0.25, locale, { style: "percent" })).toBe(expected);
  });
});

describe("formatCurrency", () => {
  it.each([
    [10, "EUR", "fr", `10,00${nbsp}€`],
    [10, "EUR", "en", "€10.00"],
    [1500, "XOF", "fr", `1${nbsp}500${nbsp}F${nbsp}CFA`],
    [1500, "XOF", "en", `F${nbsp}CFA${nbsp}1,500`],
    [1234.5, "USD", "fr", `1${nbsp}234,50${nbsp}$US`],
    [1234.5, "USD", "en", "$1,234.50"],
  ])("%d %s en %s donne %s", (amount, currency, locale, expected) => {
    expect(formatCurrency(amount, currency, locale)).toBe(expected);
  });
});

describe("formatDate", () => {
  const noon = new Date("2026-12-16T12:00:00Z");

  it.each([
    ["fr", "16 décembre 2026"],
    ["en", "December 16, 2026"],
  ])("date longue par défaut en %s", (locale, expected) => {
    expect(formatDate(noon, locale)).toBe(expected);
  });

  it.each([
    ["fr", "16/12/2026"],
    ["en", "12/16/26"],
  ])("date courte sur demande en %s", (locale, expected) => {
    expect(formatDate(noon, locale, { dateStyle: "short" })).toBe(expected);
  });

  it.each([
    ["fr", "mercredi 16 décembre 2026"],
    ["en", "Wednesday, December 16, 2026"],
  ])("date complète sur demande en %s", (locale, expected) => {
    expect(formatDate(noon, locale, { dateStyle: "full" })).toBe(expected);
  });

  it("accepte une chaîne ISO et un horodatage", () => {
    expect(formatDate("2026-12-16", "fr")).toBe("16 décembre 2026");
    expect(formatDate(noon.getTime(), "fr")).toBe("16 décembre 2026");
  });

  it("formate en UTC par défaut, quel que soit le fuseau de la machine", () => {
    expect(formatDate("2026-12-16T23:30:00Z", "fr")).toBe("16 décembre 2026");
    expect(formatDate("2026-12-16T00:30:00Z", "fr")).toBe("16 décembre 2026");
  });

  it("accepte un autre fuseau, en gardant la date longue", () => {
    expect(formatDate("2026-12-16T23:30:00Z", "fr", { timeZone: "Asia/Tokyo" })).toBe("17 décembre 2026");
  });

  it("ne laisse aucune espace fine insécable", () => {
    expect(formatDate(noon, "en", { timeStyle: "short" })).not.toContain(" ");
  });
});

describe("listLanguages", () => {
  it("nomme chaque langue en toutes lettres, dans sa propre langue", () => {
    expect(listLanguages(["fr", "en", "es", "pt", "ar"])).toEqual([
      { locale: "fr", label: "Français" },
      { locale: "en", label: "English" },
      { locale: "es", label: "Español" },
      { locale: "pt", label: "Português" },
      { locale: "ar", label: "العربية" },
    ]);
  });

  it("garde l'ordre reçu", () => {
    expect(listLanguages(["en", "fr"]).map(({ locale }) => locale)).toEqual(["en", "fr"]);
  });
});
