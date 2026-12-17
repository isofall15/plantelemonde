// @vitest-environment node
// Lecture des statistiques : cache et étiquette, traduction, et conduite quand la base ne répond pas.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cached = vi.hoisted(() => [] as { key: string[]; options: unknown }[]);
const rpc = vi.hoisted(() => vi.fn());

vi.mock("next/cache", () => ({
  unstable_cache: <T,>(read: T, key: string[], options: unknown) => {
    cached.push({ key, options });
    return read;
  },
}));
vi.mock("@/lib/supabase/public", () => ({
  createPublicSupabase: () => ({
    rpc: (name: string, args?: unknown) => ({ abortSignal: async (signal: AbortSignal) => rpc(name, args, signal) }),
  }),
}));

const { getCountryRanking, getStatistics, getStatisticsSummary } = await import("@/services/statistics/read");

const summary = { trees: 120, planters: 31, week: 6, countries: 3 };
const senegal = { code: "SN", names: { fr: "Sénégal", en: "Senegal" }, trees: 90, rank: 1 };
const overview = {
  summary,
  continents: [{ code: "AF", names: { fr: "Afrique", en: "Africa" }, trees: 120 }],
  species: [{ id: 3, names: { fr: "Manguier", en: "Mango tree" }, trees: 70 }],
  countries: [senegal],
  series: {
    day: [{ start: "2026-12-17", trees: 2 }],
    week: [{ start: "2026-12-14", trees: 6 }],
    month: [{ start: "2026-12-01", trees: 14 }],
  },
};

function answers(data: Record<string, unknown>) {
  rpc.mockImplementation(async (name: string) => ({ data: data[name], error: null }));
}

beforeEach(() => {
  answers({
    statistics_summary: summary,
    statistics_overview: overview,
    statistics_countries: { total: 45, rows: [senegal] },
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  rpc.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("cache", () => {
  it.each(["statistics:summary", "statistics:overview", "statistics:countries"])(
    "%s porte l'étiquette des statistiques et se rafraîchit au bout d'une minute",
    (key) => {
      expect(cached).toContainEqual({ key: [key], options: { tags: ["statistics"], revalidate: 60 } });
    },
  );
});

describe("lecture", () => {
  it("rend les chiffres clés tels quels", async () => {
    await expect(getStatisticsSummary()).resolves.toEqual(summary);
  });

  it.each([
    ["fr", "Afrique", "Manguier", "Sénégal"],
    ["en", "Africa", "Mango tree", "Senegal"],
  ] as const)("nomme continents, espèces et pays en %s", async (locale, continent, species, country) => {
    await expect(getStatistics(locale)).resolves.toEqual({
      summary,
      continents: [{ code: "AF", name: continent, trees: 120 }],
      species: [{ id: 3, name: species, trees: 70 }],
      countries: [{ code: "SN", name: country, trees: 90, rank: 1 }],
      series: overview.series,
    });
  });

  it("n'attend pas la base indéfiniment", async () => {
    await getStatisticsSummary();

    expect(rpc).toHaveBeenCalledWith("statistics_summary", undefined, expect.any(AbortSignal));
  });

  it("lit une page du classement, avec le nombre de pages et le total mondial", async () => {
    await expect(getCountryRanking("en", 2)).resolves.toEqual({
      page: 2,
      pages: 3,
      trees: 120,
      rows: [{ code: "SN", name: "Senegal", trees: 90, rank: 1 }],
    });
    expect(rpc).toHaveBeenCalledWith("statistics_countries", { p_page: 2, p_size: 20 }, expect.any(AbortSignal));
  });

  it("sans aucun pays, le classement a quand même une page", async () => {
    answers({ statistics_summary: { ...summary, trees: 0 }, statistics_countries: { total: 0, rows: [] } });

    await expect(getCountryRanking("fr", 1)).resolves.toEqual({ page: 1, pages: 1, trees: 0, rows: [] });
  });
});

describe("quand la base ne répond pas", () => {
  beforeEach(() => {
    rpc.mockResolvedValue({ data: null, error: { message: "connexion refusée" } });
  });

  it.each([
    ["la page", () => getStatistics("fr")],
    ["le classement", () => getCountryRanking("fr", 1)],
  ])("pendant le build, %s sort sans chiffres", async (_label, read) => {
    vi.stubEnv("NEXT_PHASE", "phase-production-build");

    await expect(read()).resolves.toBeNull();
  });

  it.each([
    ["la page", () => getStatistics("fr")],
    ["le classement", () => getCountryRanking("fr", 1)],
    ["le compteur", () => getStatisticsSummary()],
  ])("en service, %s échoue : Next.js garde alors la dernière page réussie", async (_label, read) => {
    vi.stubEnv("NEXT_PHASE", "phase-production-server");

    await expect(read()).rejects.toMatchObject({ code: "INTERNAL" });
  });

  it.each([
    ["rien", null],
    ["un compteur négatif", { ...summary, trees: -1 }],
    ["un champ absent", { trees: 3 }],
  ])("une réponse inattendue (%s) est refusée, jamais affichée", async (_label, data) => {
    rpc.mockResolvedValue({ data, error: null });

    await expect(getStatisticsSummary()).rejects.toMatchObject({ code: "INTERNAL" });
  });
});
