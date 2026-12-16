// @vitest-environment node
// Listes du formulaire « Planter un arbre » et profil du planteur, sans base.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getPlanter } from "@/services/plantations/planter";
import { listCountryOptions, listTreeTypeOptions, suggestCountry } from "@/services/plantations/reference-lists";

type Result = { data?: unknown; error?: unknown };

const results = vi.hoisted(() => new Map<string, Result>());
const calls = vi.hoisted(() => [] as { table: string; steps: [string, unknown[]][] }[]);

const client = vi.hoisted(() => () => ({
  from: (table: string) => {
    const steps: [string, unknown[]][] = [];
    calls.push({ table, steps });
    const builder: object = new Proxy(
      {},
      {
        get: (_target, method: string) => {
          if (method === "then") {
            const { data = null, error = null } = results.get(table) ?? {};
            return (resolve: (value: unknown) => void) => resolve({ data, error });
          }
          return (...args: unknown[]) => {
            steps.push([method, args]);
            return builder;
          };
        },
      },
    );
    return builder;
  },
}));

vi.mock("@/lib/supabase/public", () => ({ createPublicSupabase: client }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: async () => client() }));

const boom = { code: "", message: "connexion coupée" };

beforeEach(() => {
  results.clear();
  calls.length = 0;
});

describe("types d'arbres", () => {
  const rows = [
    { id: 4, names: { fr: "Baobab", en: "Baobab" }, is_other: false },
    { id: 7, names: { fr: "Manguier", en: "Mango tree" }, is_other: false },
    { id: 25, names: { fr: "Autre", en: "Other" }, is_other: true },
  ];

  it("ne rend que l'identifiant, le nom dans la langue, et le signe de « Autre »", async () => {
    results.set("tree_types", { data: rows });

    expect(await listTreeTypeOptions("en")).toEqual([
      { id: 4, name: "Baobab" },
      { id: 7, name: "Mango tree" },
      { id: 25, name: "Other", other: true },
    ]);
  });

  it("ne demande que les types actifs, « Autre » en dernier, avec une limite", async () => {
    results.set("tree_types", { data: rows });

    await listTreeTypeOptions("fr");

    expect(calls[0]!.steps).toEqual([
      ["select", ["id, names, is_other"]],
      ["eq", ["is_active", true]],
      ["order", ["is_other"]],
      ["order", ["sort_order"]],
      ["order", ["id"]],
      ["limit", [500]],
    ]);
  });

  it("un nom absent dans la langue est donné en français", async () => {
    results.set("tree_types", { data: [{ id: 9, names: { fr: "Néré" }, is_other: false }] });

    expect(await listTreeTypeOptions("ar")).toEqual([{ id: 9, name: "Néré" }]);
  });

  it("un type sans aucun nom ne fait pas tomber la liste", async () => {
    results.set("tree_types", { data: [{ id: 9, names: {}, is_other: false }] });

    expect(await listTreeTypeOptions("fr")).toEqual([{ id: 9, name: "" }]);
  });

  it("base en panne : SERVICE_UNAVAILABLE", async () => {
    results.set("tree_types", { error: boom });

    await expect(listTreeTypeOptions("fr")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

describe("pays", () => {
  const countries = [
    { code: "ZM", continent_code: "AF", names: { fr: "Zambie", en: "Zambia" } },
    { code: "AE", continent_code: "AS", names: { fr: "Émirats arabes unis", en: "United Arab Emirates" } },
    { code: "SN", continent_code: "AF", names: { fr: "Sénégal", en: "Senegal" } },
  ];
  const continents = [
    { code: "AF", names: { fr: "Afrique", en: "Africa" } },
    { code: "AS", names: { fr: "Asie", en: "Asia" } },
  ];

  beforeEach(() => {
    results.set("countries", { data: countries });
    results.set("continents", { data: continents });
  });

  it("rangés par ordre alphabétique de la langue, accents compris", async () => {
    expect((await listCountryOptions("fr")).countries.map(({ name }) => name)).toEqual([
      "Émirats arabes unis",
      "Sénégal",
      "Zambie",
    ]);
    expect((await listCountryOptions("en")).countries.map(({ name }) => name)).toEqual([
      "Senegal",
      "United Arab Emirates",
      "Zambia",
    ]);
  });

  it("chaque pays porte le code de son continent, et les continents leur nom", async () => {
    const list = await listCountryOptions("fr");

    expect(list.countries).toContainEqual({ code: "SN", continent: "AF", name: "Sénégal" });
    expect(list.continents).toEqual({ AF: "Afrique", AS: "Asie" });
  });

  it.each(["countries", "continents"])("lecture de « %s » en panne : SERVICE_UNAVAILABLE", async (table) => {
    results.set(table, { error: boom });

    await expect(listCountryOptions("fr")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

describe("pays proposé d'après la position", () => {
  it.each([
    ["Kafountine", { latitude: 12.9234, longitude: -16.7432 }, "SN"],
    ["Banjul", { latitude: 13.4549, longitude: -16.5775 }, "GM"],
    ["en plein Atlantique", { latitude: 25, longitude: -40 }, null],
  ])("%s : %s", (_name, point, code) => {
    expect(suggestCountry(point)).toEqual({ code });
  });
});

describe("planteur", () => {
  it.each([
    ["prénom et nom", { first_name: "Awa", last_name: "Diatta", country_code: "SN" }, { name: "Awa Diatta", countryCode: "SN" }],
    ["prénom seul", { first_name: "Awa", last_name: null, country_code: null }, { name: "Awa", countryCode: null }],
    ["profil vide", { first_name: null, last_name: null, country_code: null }, { name: "", countryCode: null }],
    ["pas de profil", null, { name: "", countryCode: null }],
  ])("%s", async (_name, row, expected) => {
    results.set("profiles", { data: row });

    expect(await getPlanter("awa")).toEqual(expected);
  });

  it("ne lit que ce qu'il montre, pour cette personne", async () => {
    await getPlanter("awa");

    expect(calls[0]!.steps).toEqual([
      ["select", ["first_name, last_name, country_code"]],
      ["eq", ["id", "awa"]],
      ["maybeSingle", []],
    ]);
  });

  it("base en panne : SERVICE_UNAVAILABLE", async () => {
    results.set("profiles", { error: boom });

    await expect(getPlanter("awa")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});
