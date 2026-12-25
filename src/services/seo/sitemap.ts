import "server-only";

import type { MetadataRoute } from "next";

import { galleryLimits } from "@/constants/gallery";
import { SITEMAP_ARTICLES, SITEMAP_CATALOGUE_PER_FILE, SITEMAP_PROFILES_PER_FILE } from "@/constants/seo";
import { AppError } from "@/lib/security/errors";
import { cataloguePages, localizedEntries, mainSitemapPages, profilePages, robotsRules } from "@/lib/seo/sitemap";
import { createPublicSupabase } from "@/lib/supabase/public";
import { NEWS_PAGE_SIZE } from "@/services/content/read";
import { orNullWhileBuilding } from "@/services/gallery/read";
import { getCountryRanking } from "@/services/statistics/read";

// Des données que tout le monde peut déjà voir, lues sans session. Chaque requête est bornée.
const TIMEOUT_MS = 8000;

type PublicView = "public_plantations" | "public_profiles" | "public_shops" | "public_products";

async function countRows(view: PublicView): Promise<number> {
  const { count, error } = await createPublicSupabase()
    .from(view)
    .select("*", { count: "exact", head: true })
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw new AppError("INTERNAL", { cause: error });
  return count ?? 0;
}

/** Une tranche d'identifiants. L'ordre est stable : sans lui, une page pourrait figurer deux fois, ou pas du tout. */
async function idsOf(view: Exclude<PublicView, "public_plantations">, from: number, size: number): Promise<string[]> {
  const { data, error } = await createPublicSupabase()
    .from(view)
    .select("id")
    .order("id")
    .range(from, from + size - 1)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw new AppError("INTERNAL", { cause: error });
  return data.flatMap(({ id }) => (id ? [id] : []));
}

async function publishedArticles(): Promise<{ slugs: string[]; total: number }> {
  const { data, count, error } = await createPublicSupabase()
    .from("articles")
    .select("slug", { count: "exact" })
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .range(0, SITEMAP_ARTICLES - 1)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw new AppError("INTERNAL", { cause: error });
  return { slugs: data.map(({ slug }) => slug), total: count ?? data.length };
}

/** Au moins un fichier, même vide, pour que son adresse existe. */
const fileIds = (rows: number, perFile: number) =>
  Array.from({ length: Math.max(1, Math.ceil(rows / perFile)) }, (_, id) => ({ id }));

export async function mainSitemap(): Promise<MetadataRoute.Sitemap> {
  const trees = (await orNullWhileBuilding(() => countRows("public_plantations"))) ?? 0;
  const ranking = await getCountryRanking("fr", 1);
  const news = (await orNullWhileBuilding(publishedArticles)) ?? { slugs: [], total: 0 };
  return localizedEntries(
    mainSitemapPages({
      galleryPages: Math.min(galleryLimits.maxPages, Math.ceil(trees / galleryLimits.pageSize)),
      rankingPages: ranking && ranking.rows.length > 0 ? ranking.pages : 0,
      newsPages: Math.ceil(news.total / NEWS_PAGE_SIZE),
      articles: news.slugs,
    }),
  );
}

export async function profileSitemapFiles(): Promise<{ id: number }[]> {
  const profiles = (await orNullWhileBuilding(() => countRows("public_profiles"))) ?? 0;
  return fileIds(profiles, SITEMAP_PROFILES_PER_FILE);
}

export async function profileSitemap(file: number): Promise<MetadataRoute.Sitemap> {
  const ids = await orNullWhileBuilding(() =>
    idsOf("public_profiles", file * SITEMAP_PROFILES_PER_FILE, SITEMAP_PROFILES_PER_FILE),
  );
  return localizedEntries(profilePages(ids ?? []));
}

/** Le plan des boutiques ouvertes et des produits en vente, les seuls que les vues publiques montrent. */
export async function catalogueSitemapFiles(): Promise<{ id: number }[]> {
  const counts = await orNullWhileBuilding(() => Promise.all([countRows("public_shops"), countRows("public_products")]));
  return fileIds(Math.max(0, ...(counts ?? [])), SITEMAP_CATALOGUE_PER_FILE);
}

export async function catalogueSitemap(file: number): Promise<MetadataRoute.Sitemap> {
  const from = file * SITEMAP_CATALOGUE_PER_FILE;
  const found = await orNullWhileBuilding(() =>
    Promise.all([
      idsOf("public_shops", from, SITEMAP_CATALOGUE_PER_FILE),
      idsOf("public_products", from, SITEMAP_CATALOGUE_PER_FILE),
    ]),
  );
  const [shops = [], products = []] = found ?? [];
  return localizedEntries(cataloguePages({ shops, products }));
}

export const robots = async (): Promise<MetadataRoute.Robots> =>
  robotsRules(await profileSitemapFiles(), await catalogueSitemapFiles());
