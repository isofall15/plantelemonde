import "server-only";

// Statistiques officielles, lues sans session dans les compteurs agrégés et gardées en cache. Ce qui
// approuve ou retire un arbre revalide l'étiquette ; sans cela, une minute suffit à les rafraîchir.

import { unstable_cache } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";

import { cacheTags } from "@/constants/cache-tags";
import type { Locale } from "@/i18n/locales";
import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import type { Period } from "@/lib/statistics/periods";
import { RANKING_PAGE_SIZE } from "@/lib/statistics/ranking";
import { createPublicSupabase } from "@/lib/supabase/public";
import { nameIn } from "@/services/plantations/reference-lists";

export const STATISTICS_MAX_AGE_SECONDS = 60;

/** Au-delà, la base est tenue pour injoignable : ni un build ni une page ne l'attendent. */
const TIMEOUT_MS = 10_000;

const count = z.number().int().nonnegative();
const names = z.record(z.string(), z.string());
const summarySchema = z.object({ trees: count, planters: count, week: count, countries: count });
const countrySchema = z.object({ code: z.string(), names, trees: count, rank: count });
const points = z.array(z.object({ start: z.iso.date(), trees: count }));
const overviewSchema = z.object({
  summary: summarySchema,
  continents: z.array(z.object({ code: z.string(), names, trees: count })),
  species: z.array(z.object({ id: z.number().int(), names, trees: count })),
  countries: z.array(countrySchema),
  series: z.object({ day: points, week: points, month: points }),
});
const rankingSchema = z.object({ total: count, rows: z.array(countrySchema) });

export type StatisticsSummary = z.output<typeof summarySchema>;

export type CountryRank = { code: string; name: string; trees: number; rank: number };

/** Ce qu'affiche la page des statistiques, dans la langue de la page. */
export type StatisticsView = {
  summary: StatisticsSummary;
  continents: { code: string; name: string; trees: number }[];
  species: { id: number; name: string; trees: number }[];
  countries: CountryRank[];
  series: Record<Period, { start: string; trees: number }[]>;
};

/** Une page du classement des pays. `trees` est le total mondial, pour calculer les parts. */
export type CountryRanking = {
  page: number;
  pages: number;
  trees: number;
  rows: CountryRank[];
};

async function parse<S extends z.ZodType>(
  schema: S,
  query: PromiseLike<{ data: unknown; error: unknown }>,
): Promise<z.output<S>> {
  const { data, error } = await query;
  if (error) throw new AppError("INTERNAL", { cause: error });
  const result = schema.safeParse(data);
  if (!result.success) throw new AppError("INTERNAL", { cause: result.error });
  return result.data;
}

const cache = { tags: [cacheTags.statistics], revalidate: STATISTICS_MAX_AGE_SECONDS };

const readSummary = unstable_cache(
  () => parse(summarySchema, createPublicSupabase().rpc("statistics_summary").abortSignal(AbortSignal.timeout(TIMEOUT_MS))),
  ["statistics:summary"],
  cache,
);

const readOverview = unstable_cache(
  () => parse(overviewSchema, createPublicSupabase().rpc("statistics_overview").abortSignal(AbortSignal.timeout(TIMEOUT_MS))),
  ["statistics:overview"],
  cache,
);

const readRanking = unstable_cache(
  (page: number) =>
    parse(
      rankingSchema,
      createPublicSupabase()
        .rpc("statistics_countries", { p_page: page, p_size: RANKING_PAGE_SIZE })
        .abortSignal(AbortSignal.timeout(TIMEOUT_MS)),
    ),
  ["statistics:countries"],
  cache,
);

/**
 * Pendant le build, une base injoignable ne doit pas empêcher de publier le site : la page sort
 * sans chiffres, et le dit. Ensuite l'erreur remonte, pour que Next.js continue de servir la
 * dernière page réussie au lieu de la remplacer par une page vide.
 */
async function orNullWhileBuilding<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (error) {
    unstable_rethrow(error);
    if (process.env.NEXT_PHASE !== "phase-production-build") throw error;
    logger.error("statistics.unavailable_at_build", { error });
    return null;
  }
}

const localized = (locale: Locale) => (row: z.output<typeof countrySchema>): CountryRank => ({
  code: row.code,
  name: nameIn(row.names, locale),
  trees: row.trees,
  rank: row.rank,
});

/** Les chiffres clés, pour la route publique qui tient le compteur à jour. */
export function getStatisticsSummary(): Promise<StatisticsSummary> {
  return readSummary();
}

/** Les chiffres clés de l'accueil, ou `null` si la base était injoignable au moment du build. */
export function getHomeSummary(): Promise<StatisticsSummary | null> {
  return orNullWhileBuilding(readSummary);
}

/** Les statistiques de la page, ou `null` si la base était injoignable au moment du build. */
export function getStatistics(locale: Locale): Promise<StatisticsView | null> {
  return orNullWhileBuilding(async () => {
    const overview = await readOverview();
    return {
      summary: overview.summary,
      continents: overview.continents.map(({ code, names: all, trees }) => ({ code, name: nameIn(all, locale), trees })),
      species: overview.species.map(({ id, names: all, trees }) => ({ id, name: nameIn(all, locale), trees })),
      countries: overview.countries.map(localized(locale)),
      series: overview.series,
    };
  });
}

/** Une page du classement. Au-delà de la dernière, `rows` est vide. */
export function getCountryRanking(locale: Locale, page: number): Promise<CountryRanking | null> {
  return orNullWhileBuilding(async () => {
    const [ranking, summary] = await Promise.all([readRanking(page), readSummary()]);
    return {
      page,
      pages: Math.max(1, Math.ceil(ranking.total / RANKING_PAGE_SIZE)),
      trees: summary.trees,
      rows: ranking.rows.map(localized(locale)),
    };
  });
}
