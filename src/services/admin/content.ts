import "server-only";

// Actualités, équipe, passages des pages et catégories. Lus avec la session de l'administrateur,
// écrits par le serveur, chaque écriture inscrite au journal.

import { revalidateTag } from "next/cache";

import { cacheTags } from "@/constants/cache-tags";
import type { AuditAction } from "@/constants/audit";
import type { CurrentUser } from "@/lib/auth/current-user";
import { blocksToText, parseBlocks, readLocalizedBlocks } from "@/lib/content/blocks";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import {
  pageSectionKeys,
  type ArticleInput,
  type CategoryInput,
  type PageSectionInput,
  type PageSectionKey,
  type TeamMemberInput,
} from "@/lib/validations/admin-tools";
import { fromDatabase } from "@/services/plantations/errors";
import { refreshPublicProducts } from "@/services/products/refresh";

import { assertAdmin } from "./access";

/** Bien au-delà de ce que l'administration affiche : une requête a toujours une limite. */
const MAX_ROWS = 200;

const refreshContent = () => revalidateTag(cacheTags.content, { expire: 0 });

/** Le français, et l'anglais seulement s'il est saisi. */
const localized = (fr: string, en: string) => (en ? { fr, en } : { fr });
const localizedBody = (fr: string, en: string) =>
  en ? { fr: parseBlocks(fr), en: parseBlocks(en) } : { fr: parseBlocks(fr) };
const translations = (value: unknown) => {
  const map = (value ?? {}) as Record<string, string | undefined>;
  return { fr: map.fr ?? "", en: map.en ?? "" };
};

async function log(actor: CurrentUser, action: AuditAction, entity: string, entityId: string, headers: Headers, metadata = {}) {
  await recordAudit({ action, entity, entityId, actorId: actor.id, headers, metadata });
}

// Actualités ---------------------------------------------------------------------------

export type ArticleSummary = { id: string; slug: string; title: string; published: boolean; updatedAt: string };

export async function listArticlesForAdmin(viewer: CurrentUser): Promise<ArticleSummary[]> {
  assertAdmin(viewer);
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("articles")
    .select("id, slug, titles, status, updated_at")
    .order("updated_at", { ascending: false })
    .limit(MAX_ROWS);
  if (error) throw fromDatabase(error);
  return data.map((row) => ({
    id: row.id,
    slug: row.slug,
    title: translations(row.titles).fr,
    published: row.status === "published",
    updatedAt: row.updated_at,
  }));
}

export async function getArticleForEdit(viewer: CurrentUser, id: string): Promise<ArticleInput | null> {
  assertAdmin(viewer);
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("articles")
    .select("id, slug, titles, summaries, bodies, status")
    .eq("id", id)
    .maybeSingle();
  if (error) throw fromDatabase(error);
  if (!data) return null;
  const titles = translations(data.titles);
  const summaries = translations(data.summaries);
  const bodies = readLocalizedBlocks(data.bodies);
  return {
    id: data.id,
    slug: data.slug,
    titleFr: titles.fr,
    titleEn: titles.en,
    summaryFr: summaries.fr,
    summaryEn: summaries.en,
    bodyFr: blocksToText(bodies.fr),
    bodyEn: blocksToText(bodies.en),
    status: data.status,
  };
}

export async function saveArticle(actor: CurrentUser, input: ArticleInput, headers: Headers): Promise<string> {
  assertAdmin(actor);
  const admin = createAdminSupabase();
  const row = {
    slug: input.slug,
    titles: localized(input.titleFr, input.titleEn),
    summaries: localized(input.summaryFr, input.summaryEn),
    bodies: localizedBody(input.bodyFr, input.bodyEn),
    status: input.status,
  };

  if (!input.id) {
    const { data, error } = await admin
      .from("articles")
      .insert({ ...row, author_id: actor.id, published_at: input.status === "published" ? new Date().toISOString() : null })
      .select("id")
      .single();
    // Adresse déjà prise : violation d'unicité, rendue en CONFLICT.
    if (error) throw fromDatabase(error);
    refreshContent();
    await log(actor, "article.create", "article", data.id, headers, { status: input.status });
    return data.id;
  }

  const before = await admin.from("articles").select("published_at").eq("id", input.id).maybeSingle();
  if (before.error) throw fromDatabase(before.error);
  if (!before.data) throw new AppError("NOT_FOUND");
  // La date de première publication reste tant que l'article reste publié.
  const publishedAt = input.status === "published" ? (before.data.published_at ?? new Date().toISOString()) : null;
  const { error } = await admin.from("articles").update({ ...row, published_at: publishedAt }).eq("id", input.id);
  if (error) throw fromDatabase(error);
  refreshContent();
  await log(actor, "article.update", "article", input.id, headers, { status: input.status });
  return input.id;
}

async function deleteRow(table: "articles" | "team_members", id: string): Promise<void> {
  const { data, error } = await createAdminSupabase().from(table).delete().eq("id", id).select("id");
  if (error) throw fromDatabase(error);
  if (data.length === 0) throw new AppError("NOT_FOUND");
  refreshContent();
}

export async function deleteArticle(actor: CurrentUser, input: { id: string; reason: string }, headers: Headers) {
  assertAdmin(actor);
  await deleteRow("articles", input.id);
  await log(actor, "article.delete", "article", input.id, headers, { reason: input.reason });
}

// Équipe -----------------------------------------------------------------------------

export type TeamMember = TeamMemberInput & { id: string };

export async function listTeamForAdmin(viewer: CurrentUser): Promise<TeamMember[]> {
  assertAdmin(viewer);
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("team_members")
    .select("id, name, roles, bios, position, active")
    .order("position")
    .order("name")
    .limit(MAX_ROWS);
  if (error) throw fromDatabase(error);
  return data.map((row) => ({
    id: row.id,
    name: row.name,
    roleFr: translations(row.roles).fr,
    roleEn: translations(row.roles).en,
    bioFr: translations(row.bios).fr,
    bioEn: translations(row.bios).en,
    position: row.position,
    active: row.active,
  }));
}

export async function saveTeamMember(actor: CurrentUser, input: TeamMemberInput, headers: Headers): Promise<string> {
  assertAdmin(actor);
  const row = {
    name: input.name,
    roles: localized(input.roleFr, input.roleEn),
    bios: input.bioFr ? localized(input.bioFr, input.bioEn) : null,
    position: input.position,
    active: input.active,
  };
  const table = createAdminSupabase().from("team_members");
  const { data, error } = input.id
    ? await table.update(row).eq("id", input.id).select("id")
    : await table.insert(row).select("id");
  if (error) throw fromDatabase(error);
  const saved = data[0];
  if (!saved) throw new AppError("NOT_FOUND");
  refreshContent();
  await log(actor, input.id ? "team.update" : "team.create", "team_member", saved.id, headers);
  return saved.id;
}

export async function deleteTeamMember(actor: CurrentUser, input: { id: string; reason: string }, headers: Headers) {
  assertAdmin(actor);
  await deleteRow("team_members", input.id);
  await log(actor, "team.delete", "team_member", input.id, headers, { reason: input.reason });
}

// Passages des pages publiques -------------------------------------------------------------

export type PageSectionText = { key: PageSectionKey; bodyFr: string; bodyEn: string };

export async function listPageSections(viewer: CurrentUser): Promise<PageSectionText[]> {
  assertAdmin(viewer);
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("page_sections").select("key, bodies").limit(pageSectionKeys.length);
  if (error) throw fromDatabase(error);
  return pageSectionKeys.map((key) => {
    const bodies = readLocalizedBlocks(data.find((row) => row.key === key)?.bodies);
    return { key, bodyFr: blocksToText(bodies.fr), bodyEn: blocksToText(bodies.en) };
  });
}

/** Un texte français vide retire le passage : la page dit de nouveau qu'il arrive bientôt. */
export async function savePageSection(actor: CurrentUser, input: PageSectionInput, headers: Headers): Promise<void> {
  assertAdmin(actor);
  const table = createAdminSupabase().from("page_sections");
  const { error } = input.bodyFr
    ? await table.upsert({
        key: input.key,
        bodies: localizedBody(input.bodyFr, input.bodyEn),
        updated_by: actor.id,
        updated_at: new Date().toISOString(),
      })
    : await table.delete().eq("key", input.key);
  if (error) throw fromDatabase(error);
  refreshContent();
  await log(actor, "page.update", "page_section", input.key, headers);
}

// Catégories de produits ------------------------------------------------------------

export type AdminCategory = CategoryInput & { slug: string };

export async function listCategoriesForAdmin(viewer: CurrentUser): Promise<AdminCategory[]> {
  assertAdmin(viewer);
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("product_categories")
    .select("id, slug, names, active")
    .order("id")
    .limit(MAX_ROWS);
  if (error) throw fromDatabase(error);
  return data.map((row) => ({
    id: row.id,
    slug: row.slug,
    nameFr: translations(row.names).fr,
    nameEn: translations(row.names).en,
    active: row.active,
  }));
}

/** Change les noms d'une catégorie, l'ouvre ou la ferme. Une catégorie ne se supprime pas. */
export async function saveCategory(actor: CurrentUser, input: CategoryInput, headers: Headers): Promise<void> {
  assertAdmin(actor);
  const { data, error } = await createAdminSupabase()
    .from("product_categories")
    .update({ names: { fr: input.nameFr, en: input.nameEn }, active: input.active })
    .eq("id", input.id)
    .select("id");
  if (error) throw fromDatabase(error);
  if (data.length === 0) throw new AppError("NOT_FOUND");
  refreshPublicProducts();
  await log(actor, "category.update", "product_category", String(input.id), headers, { active: input.active });
}
