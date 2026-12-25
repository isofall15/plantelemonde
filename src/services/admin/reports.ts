import "server-only";

// La file des signalements et les décisions de la modération (version minimale : la complète vient
// au Prompt 24). Le rôle est revérifié ici, puis une troisième fois par la base.

import { revalidateTag } from "next/cache";

import { cacheTags } from "@/constants/cache-tags";
import { reportTargets, socialLimits, type ReportReason, type ReportTarget } from "@/constants/social";
import { PRODUCT_PHOTO_BUCKET, PUBLIC_BUCKET } from "@/constants/storage";
import type { Locale } from "@/i18n/locales";
import type { CurrentUser } from "@/lib/auth/current-user";
import { fullName } from "@/lib/gallery/cards";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { decodeSocialCursor, encodeSocialCursor } from "@/lib/social/cursor";
import { createAdminSupabase } from "@/lib/supabase/admin";
import type { ResolveReportInput } from "@/lib/validations/social";
import { readReportedMessages } from "@/services/messaging/reported";
import { removePhotoFiles } from "@/services/products/photos";
import { refreshPublicProducts } from "@/services/products/refresh";
import { afterCursor } from "@/services/plantations/cursor";
import { fromSocialDatabase } from "@/services/social/errors";

import { assertStaff } from "./access";
import { pageOf, readCursor, type Page } from "./list";
import { removePlantation } from "./remove";

type Person = { id: string; name: string };

export type ReportedContent =
  | { type: "comment"; text: string; author: Person; plantationId: string; visible: boolean }
  | { type: "plantation"; title: string; message: string | null; photo: string | null; owner: Person | null; published: boolean }
  | { type: "profile"; person: Person; bio: string | null; active: boolean }
  // Le seul message signalé : le reste de la conversation reste fermé à la modération. `null` : la
  // clé remise avec le signalement ne l'ouvre pas.
  | { type: "message"; text: string | null; author: Person; visible: boolean }
  | { type: "product"; name: string; text: string; photo: string | null; shop: string; visible: boolean };

export type ReportGroup = {
  targetType: ReportTarget;
  targetId: string;
  reports: number;
  reasons: ReportReason[];
  firstAt: string;
  /** `null` : le contenu n'existe plus. */
  content: ReportedContent | null;
};

export type ReportQueue = { items: ReportGroup[]; nextCursor: string | null };

type ReportedProduct = {
  id: string;
  name: string;
  description: string;
  status: string;
  shops: { name: string };
  product_photos: { position: number; thumbnail_path: string }[];
};

type QueueRow = { target_type: ReportTarget; target_id: string; reports: number; reasons: ReportReason[]; first_at: string };

const isShown = (type: string): type is ReportTarget => (reportTargets as readonly string[]).includes(type);

/** Ce que montrent les signalements d'une page, lu en une fois par nature de contenu. */
async function readContents(rows: QueueRow[], locale: Locale): Promise<Map<string, ReportedContent>> {
  const admin = createAdminSupabase();
  const idsOf = (type: ReportTarget) => rows.filter((row) => row.target_type === type).map((row) => row.target_id);
  const [comments, trees, published, messages, products] = await Promise.all([
    admin.from("comments").select("id, content, status, plantation_id, user_id").in("id", idsOf("comment")).limit(50),
    admin
      .from("plantations")
      .select("id, status, message, city, country_code, other_tree_label, tree_type_id, user_id")
      .in("id", idsOf("plantation"))
      .limit(50),
    admin.from("public_plantations").select("id, photo_thumbnail_path").in("id", idsOf("plantation")).limit(50),
    readReportedMessages(idsOf("message")),
    admin
      .from("products")
      .select("id, name, description, status, shops!inner(name), product_photos(position, thumbnail_path)")
      .in("id", idsOf("product"))
      .limit(50),
  ]);
  for (const result of [comments, trees, published, products]) {
    if (result.error) throw fromSocialDatabase(result.error);
  }

  const people = [
    ...(comments.data ?? []).map((row) => row.user_id),
    ...(trees.data ?? []).flatMap((row) => (row.user_id ? [row.user_id] : [])),
    ...messages.map((row) => row.authorId),
    ...idsOf("profile"),
  ];
  const [profiles, types] = await Promise.all([
    admin.from("profiles").select("id, first_name, last_name, bio, status").in("id", people).limit(150),
    admin
      .from("tree_types")
      .select("id, names")
      .in("id", (trees.data ?? []).map((row) => row.tree_type_id))
      .limit(50),
  ]);
  if (profiles.error) throw fromSocialDatabase(profiles.error);
  if (types.error) throw fromSocialDatabase(types.error);

  const profileOf = new Map(profiles.data.map((row) => [row.id, row]));
  const personOf = (id: string): Person => {
    const row = profileOf.get(id);
    return { id, name: fullName(row?.first_name ?? null, row?.last_name ?? null) };
  };
  const typeName = new Map(
    types.data.map((row) => {
      const names = row.names as Record<string, string>;
      return [row.id, names[locale] ?? names.fr ?? ""];
    }),
  );
  const photoOf = new Map((published.data ?? []).map((row) => [row.id, row.photo_thumbnail_path]));

  const found = new Map<string, ReportedContent>();
  for (const row of comments.data ?? []) {
    found.set(row.id, {
      type: "comment",
      text: row.content,
      author: personOf(row.user_id),
      plantationId: row.plantation_id,
      visible: row.status === "visible",
    });
  }
  for (const row of messages) {
    found.set(row.id, { type: "message", text: row.text, author: personOf(row.authorId), visible: row.visible });
  }
  for (const row of trees.data ?? []) {
    const path = photoOf.get(row.id);
    found.set(row.id, {
      type: "plantation",
      title: [row.other_tree_label ?? typeName.get(row.tree_type_id), row.city ?? row.country_code].filter(Boolean).join(", "),
      message: row.message,
      photo: path ? admin.storage.from(PUBLIC_BUCKET).getPublicUrl(path).data.publicUrl : null,
      owner: row.user_id ? personOf(row.user_id) : null,
      published: row.status === "approved",
    });
  }
  for (const row of (products.data ?? []) as unknown as ReportedProduct[]) {
    const [first] = [...row.product_photos].sort((left, right) => left.position - right.position);
    found.set(row.id, {
      type: "product",
      name: row.name,
      text: row.description,
      photo: first ? admin.storage.from(PRODUCT_PHOTO_BUCKET).getPublicUrl(first.thumbnail_path).data.publicUrl : null,
      shop: row.shops.name,
      visible: row.status === "published",
    });
  }
  for (const id of idsOf("profile")) {
    const row = profileOf.get(id);
    if (row) found.set(id, { type: "profile", person: personOf(id), bio: row.bio, active: row.status === "active" });
  }
  return found;
}

/**
 * Les signalements ouverts, un par contenu, les plus anciens d'abord. Chaque message privé montré à
 * la modération est inscrit au journal d'audit.
 */
export async function listReportQueue(
  actor: CurrentUser,
  locale: Locale,
  cursor?: string,
  headers: Headers = new Headers(),
): Promise<ReportQueue> {
  assertStaff(actor);
  // Un curseur illisible ramène au début.
  const after = cursor ? decodeSocialCursor(cursor) : null;
  const size = socialLimits.reportsPageSize;
  const { data, error } = await createAdminSupabase().rpc("report_queue", {
    p_limit: size + 1,
    ...(after ? { p_after_at: after[0], p_after_id: after[1] } : {}),
  });
  if (error) throw fromSocialDatabase(error);

  const page = data.slice(0, size);
  const last = page.at(-1);
  const rows = page.filter((row): row is QueueRow => isShown(row.target_type));
  const contents = await readContents(rows, locale);
  for (const row of rows) {
    if (contents.get(row.target_id)?.type !== "message") continue;
    await recordAudit({
      action: "report.message_viewed",
      entity: "message",
      entityId: row.target_id,
      actorId: actor.id,
      headers,
    });
  }

  return {
    items: rows.map((row) => ({
      targetType: row.target_type,
      targetId: row.target_id,
      reports: row.reports,
      reasons: row.reasons,
      firstAt: row.first_at,
      content: contents.get(row.target_id) ?? null,
    })),
    nextCursor: data.length > size && last ? encodeSocialCursor([last.first_at, last.target_id]) : null,
  };
}

export type HandledReport = {
  id: string;
  targetType: ReportTarget;
  reason: ReportReason;
  resolution: "hidden" | "removed" | "warned" | "dismissed" | null;
  handledAt: string;
  handledBy: string | null;
};

/** Les signalements déjà traités, les plus récents d'abord. */
export async function listHandledReports(actor: CurrentUser, cursor?: string): Promise<Page<HandledReport>> {
  assertStaff(actor);
  const admin = createAdminSupabase();
  let query = admin
    .from("reports")
    .select("id, target_type, reason, resolution, handled_at, handler:profiles!reports_handled_by_fkey(first_name, last_name)")
    .neq("status", "open")
    .not("handled_at", "is", null);
  const after = readCursor(cursor);
  if (after) query = query.or(afterCursor("handled_at", after, false));
  const size = socialLimits.reportsPageSize;
  const { data, error } = await query
    .order("handled_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(size + 1);
  if (error) throw fromSocialDatabase(error);
  return pageOf(
    data,
    size,
    (row) => [row.handled_at!, row.id],
    (row) => ({
      id: row.id,
      targetType: row.target_type,
      reason: row.reason,
      resolution: row.resolution as HandledReport["resolution"],
      handledAt: row.handled_at!,
      handledBy: row.handler ? fullName(row.handler.first_name, row.handler.last_name) || null : null,
    }),
  );
}

/** La publication signalée est supprimée avec ses photos, comme depuis sa fiche. */
async function removeReportedTree(actor: CurrentUser, id: string, reason: string, headers: Headers): Promise<void> {
  const { data, error } = await createAdminSupabase().from("plantations").select("updated_at").eq("id", id).maybeSingle();
  if (error) throw fromSocialDatabase(error);
  // Déjà supprimée par ailleurs : il reste à fermer les signalements.
  if (data) await removePlantation(actor, { id, seen_at: data.updated_at, reason, confirm: true }, headers);
}

/** Un produit refusé ne garde pas ses photos : fichiers publics, puis leurs lignes. */
async function dropProductPhotos(productId: string): Promise<void> {
  const admin = createAdminSupabase();
  const { data, error } = await admin
    .from("product_photos")
    .select("thumbnail_path, medium_path")
    .eq("product_id", productId)
    .limit(10);
  if (error) throw fromSocialDatabase(error);
  await removePhotoFiles(data ?? []);
  const dropped = await admin.from("product_photos").delete().eq("product_id", productId);
  if (dropped.error) throw fromSocialDatabase(dropped.error);
}

export async function resolveReport(actor: CurrentUser, input: ResolveReportInput, headers: Headers): Promise<void> {
  assertStaff(actor);
  const { target_type, target_id, action, reason } = input;
  if (target_type === "plantation" && action === "removed") {
    await removeReportedTree(actor, target_id, reason ?? "", headers);
  }

  const { data, error } = await createAdminSupabase().rpc("resolve_reports", {
    p_actor_id: actor.id,
    p_target_type: target_type,
    p_target_id: target_id,
    p_action: action,
  });
  if (error) throw fromSocialDatabase(error);
  // Plus rien d'ouvert : quelqu'un d'autre vient de s'en charger.
  if (data === 0) throw new AppError("CONFLICT");

  if (action === "hidden" || action === "removed") {
    if (target_type === "product") {
      if (action === "removed") await dropProductPhotos(target_id);
      refreshPublicProducts();
    } else {
      // Un arbre ou un commentaire retiré change la galerie, la carte et les statistiques.
      revalidateTag(cacheTags.map, { expire: 0 });
      revalidateTag(cacheTags.statistics, { expire: 0 });
    }
  }

  await recordAudit({
    action: `report.${action}`,
    entity: "report",
    entityId: target_id,
    actorId: actor.id,
    headers,
    metadata: { target: target_type, closed: data },
  });
}
