import "server-only";

// Ce que l'administration publie, lu sans session : la RLS ne montre que les articles publiés et
// les fiches affichées.

import { unstable_cache } from "next/cache";
import { z } from "zod";

import { cacheTags } from "@/constants/cache-tags";
import type { Locale } from "@/i18n/locales";
import { blocksFor, type Block } from "@/lib/content/blocks";
import { AppError } from "@/lib/security/errors";
import { createPublicSupabase } from "@/lib/supabase/public";
import { orNullWhileBuilding } from "@/services/gallery/read";
import { nameIn } from "@/services/plantations/reference-lists";

const TIMEOUT_MS = 10_000;
const MAX_TEAM = 60;

export const CONTENT_REVALIDATE_SECONDS = 300;
export const NEWS_PAGE_SIZE = 12;

const cache = { tags: [cacheTags.content], revalidate: CONTENT_REVALIDATE_SECONDS };

const translated = z.record(z.string(), z.string());
const summaryRow = z.object({ slug: z.string(), titles: translated, summaries: translated, published_at: z.string() });
const articleRow = summaryRow.extend({ bodies: z.unknown() });
const teamRow = z.object({ id: z.uuid(), name: z.string(), roles: translated, bios: translated.nullable() });

function parsed<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const result = schema.safeParse(data);
  if (!result.success) throw new AppError("INTERNAL", { cause: result.error });
  return result.data;
}

export type NewsSummary = { slug: string; title: string; summary: string; publishedAt: string };
export type NewsPage = { items: NewsSummary[]; page: number; more: boolean };
export type Article = NewsSummary & { body: Block[] };
export type TeamEntry = { id: string; name: string; role: string; bio: string };

const toSummary = (row: z.output<typeof summaryRow>, locale: Locale): NewsSummary => ({
  slug: row.slug,
  title: nameIn(row.titles, locale),
  summary: nameIn(row.summaries, locale),
  publishedAt: row.published_at,
});

async function readNewsRows(page: number) {
  const from = (page - 1) * NEWS_PAGE_SIZE;
  const { data, error } = await createPublicSupabase()
    .from("articles")
    .select("slug, titles, summaries, published_at")
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .order("id", { ascending: false })
    // Une ligne de plus dit s'il y a une suite.
    .range(from, from + NEWS_PAGE_SIZE)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw new AppError("INTERNAL", { cause: error });
  return parsed(z.array(summaryRow), data);
}

const readCachedNews = unstable_cache(readNewsRows, ["content:news"], cache);

/** Une page d'actualités, les plus récentes d'abord, ou `null` si la base manquait au build. */
export async function getNews(locale: Locale, page: number): Promise<NewsPage | null> {
  const rows = await orNullWhileBuilding(() => readCachedNews(page));
  if (!rows) return null;
  return {
    items: rows.slice(0, NEWS_PAGE_SIZE).map((row) => toSummary(row, locale)),
    page,
    more: rows.length > NEWS_PAGE_SIZE,
  };
}

async function readArticleRow(slug: string) {
  const { data, error } = await createPublicSupabase()
    .from("articles")
    .select("slug, titles, summaries, bodies, published_at")
    .eq("slug", slug)
    .eq("status", "published")
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
    .maybeSingle();
  if (error) throw new AppError("INTERNAL", { cause: error });
  return data ? parsed(articleRow, data) : null;
}

const readCachedArticle = unstable_cache(readArticleRow, ["content:article"], cache);

export async function getArticle(locale: Locale, slug: string): Promise<Article | null> {
  // Une adresse qui n'a pas la forme d'un article ne va pas jusqu'à la base.
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 80) return null;
  const row = await orNullWhileBuilding(() => readCachedArticle(slug));
  if (!row) return null;
  return { ...toSummary(row, locale), body: blocksFor(row.bodies, locale) };
}

async function readTeamRows() {
  const { data, error } = await createPublicSupabase()
    .from("team_members")
    .select("id, name, roles, bios")
    .eq("active", true)
    .order("position")
    .order("name")
    .limit(MAX_TEAM)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw new AppError("INTERNAL", { cause: error });
  return parsed(z.array(teamRow), data);
}

const readCachedTeam = unstable_cache(readTeamRows, ["content:team"], cache);

export async function getTeam(locale: Locale): Promise<TeamEntry[]> {
  const rows = (await orNullWhileBuilding(readCachedTeam)) ?? [];
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    role: nameIn(row.roles, locale),
    bio: row.bios ? nameIn(row.bios, locale) : "",
  }));
}

async function readSectionBodies(key: string) {
  const { data, error } = await createPublicSupabase()
    .from("page_sections")
    .select("bodies")
    .eq("key", key)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
    .maybeSingle();
  if (error) throw new AppError("INTERNAL", { cause: error });
  return data?.bodies ?? null;
}

const readCachedSection = unstable_cache(readSectionBodies, ["content:section"], cache);

/** Un passage rédigé par l'administration, vide tant qu'il n'est pas écrit. */
export async function getPageSection(locale: Locale, key: "about.history" | "contact.hours"): Promise<Block[]> {
  const bodies = await orNullWhileBuilding(() => readCachedSection(key));
  return bodies ? blocksFor(bodies, locale) : [];
}
