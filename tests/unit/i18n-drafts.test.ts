// @vitest-environment node
// Les brouillons es, pt et ar, et leur activation par la seule constante `releasedDrafts`.
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { offlinePagesFor } from "../../scripts/build-sw.mjs";
import { findArgumentError, flattenMessages } from "../../scripts/check-i18n.mjs";
import { builtLocales, readLocales } from "../../scripts/locales.mjs";
import critical from "@/i18n/critical-messages.json";
import { allLocales, draftLocales, getDirection, locales } from "@/i18n/locales";
import { formatMoney } from "@/lib/payments/money";
import { formatDate, formatNumber, listLanguages } from "@/lib/utils/format";

const read = (locale: string) =>
  flattenMessages(JSON.parse(readFileSync(`src/i18n/messages/${locale}.json`, "utf8"))) as Map<string, string>;

const sample = (released: string) => `
const validatedLocales = ["fr", "en"] as const;
export const draftLocales = ["es", "pt", "ar"] as const;
const releasedDrafts = [${released}] as const satisfies readonly string[];
`;

describe("liste des langues lue par les scripts", () => {
  it("est celle de locales.ts", () => {
    const { served, drafts, all } = readLocales();
    expect(served).toEqual([...locales]);
    expect(drafts).toEqual([...draftLocales]);
    expect(all).toEqual([...allLocales]);
  });

  it("sert un brouillon dès qu'il est inscrit dans releasedDrafts", () => {
    expect(readLocales(sample('"es"')).served).toEqual(["fr", "en", "es"]);
    expect(readLocales(sample("")).served).toEqual(["fr", "en"]);
  });

  it("refuse de publier une langue sans brouillon, ou une liste calculée", () => {
    expect(() => readLocales(sample('"de"'))).toThrow("de");
    expect(() => readLocales(sample("...others"))).toThrow("releasedDrafts");
  });

  it("ajoute les brouillons au seul build d'essai", () => {
    expect(builtLocales({ NEXT_PUBLIC_I18N_PREVIEW_DRAFTS: "1" })).toEqual([...allLocales]);
    expect(builtLocales({ NEXT_PUBLIC_I18N_PREVIEW_DRAFTS: "" })).toEqual([...locales]);
  });

  it("installe les pages hors ligne de chaque langue servie", () => {
    expect(offlinePagesFor(["fr", "en", "es"]).map((page: { url: string }) => page.url)).toEqual([
      "/fr/hors-ligne",
      "/en/offline",
      "/es/hors-ligne",
      "/fr/hors-ligne/planter",
      "/en/offline/plant",
      "/es/hors-ligne/planter",
    ]);
  });
});

describe.each([...draftLocales])("brouillon %s", (locale) => {
  const french = read("fr");
  const draft = read(locale);

  it("a toutes les clés du français, et aucune autre", () => {
    expect([...draft.keys()]).toEqual([...french.keys()]);
  });

  it("a son écran de secours et son manifeste d'installation", () => {
    const { title, description, retry } = JSON.parse(readFileSync(`src/i18n/messages/${locale}.json`, "utf8")).errors;
    expect(critical[locale]).toEqual({ title, description, retry });

    const manifest = JSON.parse(readFileSync(`public/manifest.${locale}.json`, "utf8"));
    expect(manifest).toMatchObject({ lang: locale, dir: getDirection(locale), start_url: `/${locale}` });
    expect(manifest.shortcuts.map((shortcut: { url: string }) => shortcut.url)).toEqual([
      `/${locale}/planter`,
      `/${locale}/carte`,
    ]);
  });

  it("garde les variables et les balises de chaque message", () => {
    const errors = [...draft].flatMap(([key, value]) => {
      const problem = findArgumentError(french.get(key)!, value);
      return problem ? [`${key} : ${problem}`] : [];
    });
    expect(errors).toEqual([]);
  });
});

describe("nombres, devises et dates", () => {
  // Les chiffres restent occidentaux en arabe : les téléphones, coordonnées et montants s'y lisent.
  it.each([
    ["es", "Español", /^1\.234\.567,5$/, /15\.000/, /25 de diciembre de 2026/],
    ["pt", "Português", /^1\.234\.567,5$/, /15\.000/, /25 de dezembro de 2026/],
    ["ar", "العربية", /^1,234,567\.5$/, /15,000/, /25 ديسمبر 2026/],
  ])("%s", (locale, name, number, amount, date) => {
    expect(listLanguages([locale])[0]?.label).toBe(name);
    expect(formatNumber(1234567.5, locale)).toMatch(number);
    expect(formatMoney(1_500_000, "XOF", locale)).toMatch(amount);
    expect(formatDate("2026-12-25T12:00:00Z", locale)).toMatch(date);
  });
});

describe("variables d'un message", () => {
  it("accepte d'autres formes du pluriel, pas d'autres variables", () => {
    const french = "{count, plural, one {# arbre} other {# arbres}} de {name}";

    expect(findArgumentError(french, "{name} : {count, plural, zero {# x} two {# y} other {# z}}")).toBeNull();
    expect(findArgumentError(french, "{count, plural, other {# z}}")).toContain("{name}");
    expect(findArgumentError("Bonjour", "Hola {name}")).toContain("{name}");
    expect(findArgumentError("<b>a</b>", "a")).toContain("<b>");
  });

  it("signale un message illisible", () => {
    expect(findArgumentError("{count}", "{count, plural, one {x}")).toContain("illisible");
  });
});
