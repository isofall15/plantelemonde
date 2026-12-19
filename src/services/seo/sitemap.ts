import "server-only";

import type { MetadataRoute } from "next";

import { galleryLimits } from "@/constants/gallery";
import { SITEMAP_PROFILES_PER_FILE } from "@/constants/seo";
import { AppError } from "@/lib/security/errors";
import { localizedEntries, mainSitemapPages, profilePages, robotsRules } from "@/lib/seo/sitemap";
import { createPublicSupabase } from "@/lib/supabase/public";
import { orNullWhileBuilding } from "@/services/gallery/read";
import { getCountryRanking } from "@/services/statistics/read";

// Des données que tout le monde peut déjà voir, lues sans session. Chaque requête est bornée.
const TIMEOUT_MS = 8000;

async function countRows(view: "public_plantations" | "public_profiles"): Promise<number> {
  const { count, error } = await createPublicSupabase()
    .from(view)
    .select("*", { count: "exact", head: true })
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw new AppError("INTERNAL", { cause: error });
  return count ?? 0;
}

export async function mainSitemap(): Promise<MetadataRoute.Sitemap> {
  const trees = (await orNullWhileBuilding(() => countRows("public_plantations"))) ?? 0;
  const ranking = await getCountryRanking("fr", 1);
  return localizedEntries(
    mainSitemapPages({
      galleryPages: Math.min(galleryLimits.maxPages, Math.ceil(trees / galleryLimits.pageSize)),
      rankingPages: ranking && ranking.rows.length > 0 ? ranking.pages : 0,
    }),
  );
}

/** Les fichiers du plan des profils : au moins un, même vide, pour que son adresse existe. */
export async function profileSitemapFiles(): Promise<{ id: number }[]> {
  const profiles = (await orNullWhileBuilding(() => countRows("public_profiles"))) ?? 0;
  const files = Math.max(1, Math.ceil(profiles / SITEMAP_PROFILES_PER_FILE));
  return Array.from({ length: files }, (_, id) => ({ id }));
}

export async function profileSitemap(file: number): Promise<MetadataRoute.Sitemap> {
  const first = file * SITEMAP_PROFILES_PER_FILE;
  const ids = await orNullWhileBuilding(async () => {
    const { data, error } = await createPublicSupabase()
      .from("public_profiles")
      .select("id")
      // Un ordre stable : sans lui, un profil pourrait figurer dans deux fichiers, ou dans aucun.
      .order("id")
      .range(first, first + SITEMAP_PROFILES_PER_FILE - 1)
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (error) throw new AppError("INTERNAL", { cause: error });
    return data.flatMap(({ id }) => (id ? [id] : []));
  });
  return localizedEntries(profilePages(ids ?? []));
}

export const robots = async (): Promise<MetadataRoute.Robots> => robotsRules(await profileSitemapFiles());
