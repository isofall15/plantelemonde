// Les deux routes des statistiques : métadonnées, revalidation, numéro de page, aperçu protégé.
import { createTranslator } from "next-intl";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as RankingPage from "@/app/[locale]/statistiques/pays/[page]/page";
import * as StatisticsPage from "@/app/[locale]/statistiques/page";
import StatisticsPreviewPage from "@/app/[locale]/styleguide/statistiques/page";
import { CountriesScreen } from "@/components/statistics/countries-screen";
import { StatisticsScreen } from "@/components/statistics/statistics-screen";
import { statisticsFixture } from "@/components/ui/styleguide/statistics-fixture";
import { rankingPageSchema } from "@/lib/validations/statistics";

import { messages } from "../helpers/render-with-intl";

const getStatistics = vi.hoisted(() => vi.fn());
const getCountryRanking = vi.hoisted(() => vi.fn());

vi.mock("@/services/statistics/read", () => ({ getStatistics, getCountryRanking }));
vi.mock("@/i18n/navigation", () => ({ Link: () => null }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("next-intl/server", () => ({
  setRequestLocale: () => {},
  getTranslations: async ({ locale, namespace }: { locale: "fr" | "en"; namespace: "pages" | "stats.ranking" }) =>
    createTranslator({ locale, messages: messages[locale], namespace }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

const searchParams = Promise.resolve({});
const props = (locale: "fr" | "en") => ({ params: Promise.resolve({ locale }), searchParams });
const rankingProps = (locale: "fr" | "en", page: string) => ({ params: Promise.resolve({ locale, page }), searchParams });

describe("/statistiques", () => {
  it("se rafraîchit toutes les minutes", () => {
    expect(StatisticsPage.revalidate).toBe(60);
  });

  it.each(["fr", "en"] as const)("a ses métadonnées, en %s", async (locale) => {
    await expect(StatisticsPage.generateMetadata(props(locale))).resolves.toEqual({
      title: messages[locale].pages.statistics.title,
      description: messages[locale].pages.statistics.description,
    });
  });

  it.each(["fr", "en"] as const)("affiche les statistiques lues en %s, avec un compteur tenu à jour", async (locale) => {
    getStatistics.mockResolvedValue(statisticsFixture);

    const element = (await StatisticsPage.default(props(locale))) as ReactElement;

    expect(getStatistics).toHaveBeenCalledExactlyOnceWith(locale);
    expect(element.type).toBe(StatisticsScreen);
    expect(element.props).toEqual({ statistics: statisticsFixture, live: true });
  });
});

describe("/statistiques/pays/[page]", () => {
  it("se rafraîchit toutes les minutes", () => {
    expect(RankingPage.revalidate).toBe(60);
  });

  // Seules les adresses préparées au build existent (dynamicParams = false, posé sur cette page et
  // non plus sur le layout racine, D-061) : une page du classement qui ne l'est pas répond 404. Il
  // faut donc de quoi ranger tous les pays du monde.
  it("refuse toute page qui n'a pas été préparée au build", () => {
    expect(RankingPage.dynamicParams).toBe(false);
  });

  it("prépare au build toutes les pages que 250 pays peuvent remplir, à 20 par page", () => {
    expect(RankingPage.generateStaticParams()).toEqual(
      Array.from({ length: 13 }, (_, index) => ({ page: String(index + 1) })),
    );
  });

  it.each(["fr", "en"] as const)("a ses métadonnées, en %s", async (locale) => {
    await expect(RankingPage.generateMetadata(rankingProps(locale, "1"))).resolves.toEqual({
      title: messages[locale].stats.ranking.title,
      description: messages[locale].stats.ranking.description,
    });
  });

  it("lit la page demandée", async () => {
    getCountryRanking.mockResolvedValue(null);

    const element = (await RankingPage.default(rankingProps("en", "3"))) as ReactElement;

    expect(getCountryRanking).toHaveBeenCalledExactlyOnceWith("en", 3);
    expect(element.type).toBe(CountriesScreen);
  });

  it.each(["abc", "0", "01", "-1", "1.5", "100"])("« %s » n'est pas un numéro de page, et la base n'est pas interrogée", async (page) => {
    await expect(RankingPage.default(rankingProps("fr", page))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(getCountryRanking).not.toHaveBeenCalled();
  });
});

describe("numéro de page", () => {
  it.each([
    ["1", 1],
    ["12", 12],
    ["99", 99],
  ])("« %s » vaut %i", (value, expected) => {
    expect(rankingPageSchema.parse(value)).toBe(expected);
  });
});

describe("aperçu avec des chiffres fixes", () => {
  it("est introuvable en production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("STYLEGUIDE_ENABLED", "");

    await expect(StatisticsPreviewPage(props("fr"))).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("s'affiche quand le styleguide est activé, sans relire la base", async () => {
    vi.stubEnv("STYLEGUIDE_ENABLED", "1");

    const element = (await StatisticsPreviewPage(props("fr"))) as ReactElement;

    expect(element.props).toEqual({ statistics: statisticsFixture });
    expect(getStatistics).not.toHaveBeenCalled();
  });
});
