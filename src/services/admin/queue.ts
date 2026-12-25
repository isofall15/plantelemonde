import "server-only";

import { adminLimits } from "@/constants/limits";
import type { Locale } from "@/i18n/locales";
import type { CurrentUser } from "@/lib/auth/current-user";
import { AppError } from "@/lib/security/errors";
import { createServerSupabase } from "@/lib/supabase/server";
import { displayStatus, type DisplayStatus } from "@/lib/utils/plantation-status";
import type { QueueSearch } from "@/lib/validations/admin";
import type { PlantationStatus } from "@/lib/validations/plantation";
import { afterCursor, decodeCursor, encodeCursor, type Cursor } from "@/services/plantations/cursor";
import { fromDatabase } from "@/services/plantations/errors";
import { namesFor } from "@/services/plantations/names";
import { signedPhotoUrls } from "@/services/plantations/view";

import { assertStaff } from "./access";

// Les déclarations vues par l'équipe de modération. Lues avec sa session : la RLS vérifie le rôle
// une seconde fois.

type Client = Awaited<ReturnType<typeof createServerSupabase>>;

/** Ce qui attend une décision se traite des plus anciennes aux plus récentes. Le reste se relit à l'envers. */
const oldestFirst = (status: PlantationStatus) => status === "pending" || status === "flagged";

/** La requête de la file, filtres posés, sans ordre ni limite. */
function filtered<const Columns extends string>(supabase: Client, columns: Columns, search: QueueSearch) {
  let query = supabase.from("plantations").select(columns).eq("status", search.statut);
  if (search.pays) query = query.eq("country_code", search.pays);
  if (search.arbre !== undefined) query = query.eq("tree_type_id", search.arbre);
  if (search.verifier) query = query.not("review_reasons", "eq", "{}");
  if (search.depuis) query = query.gte("declared_at", `${search.depuis}T00:00:00Z`);
  // La fin de la période est comprise : on s'arrête avant le lendemain.
  if (search.jusqua) {
    query = query.lt("declared_at", new Date(Date.parse(`${search.jusqua}T00:00:00Z`) + 86_400_000).toISOString());
  }
  // Les caractères qui ont un sens dans un motif sont pris pour eux-mêmes.
  if (search.ville) query = query.ilike("city", `%${search.ville.replace(/[\\%_]/g, "\\$&")}%`);
  if (search.planteur) query = query.eq("user_id", search.planteur);
  return query;
}

/** Une ligne de la file. Rien sur la personne qui a planté : la liste n'en a pas besoin. */
export type QueueItem = {
  id: string;
  status: DisplayStatus;
  tree: string;
  country: string;
  city: string | null;
  declaredAt: string;
  needsCheck: boolean;
  thumbnailUrl: string | null;
};

export type QueuePage = {
  items: QueueItem[];
  /** À remettre dans `suite` pour la page suivante ; `null` sur la dernière. */
  nextCursor: string | null;
};

function cursorOf(search: QueueSearch): Cursor | null {
  if (!search.suite) return null;
  try {
    return decodeCursor(search.suite);
  } catch (error) {
    // Une adresse abîmée rend la première page.
    if (error instanceof AppError && error.code === "VALIDATION_FAILED") return null;
    throw error;
  }
}

/** Une page de la file de modération, filtrée. */
export async function listQueue(
  viewer: CurrentUser,
  search: QueueSearch,
  locale: Locale,
  pageSize: number = adminLimits.pageSize,
): Promise<QueuePage> {
  assertStaff(viewer);
  const supabase = await createServerSupabase();
  const ascending = oldestFirst(search.statut);
  const cursor = cursorOf(search);

  let query = filtered(
    supabase,
    "id, status, correction_requested_at, tree_type_id, other_tree_label, country_code, city, declared_at, review_reasons, photo:plantation_photos!plantations_primary_photo_fk(thumbnail_path)",
    search,
  );
  if (cursor) query = query.or(afterCursor("declared_at", cursor, ascending));

  const { data, error } = await query
    .order("declared_at", { ascending })
    .order("id", { ascending })
    // Une ligne de plus que la page dit s'il y a une suite, sans compter.
    .limit(pageSize + 1);
  if (error) throw fromDatabase(error);

  const page = data.slice(0, pageSize);
  const [urls, names] = await Promise.all([
    signedPhotoUrls(
      supabase,
      page.flatMap(({ photo }) => (photo ? [photo.thumbnail_path] : [])),
    ),
    namesFor(page, locale),
  ]);

  const last = page.at(-1);
  return {
    items: page.map((row) => ({
      id: row.id,
      status: displayStatus(row),
      tree: row.other_tree_label ?? names.trees.get(row.tree_type_id)?.name ?? "",
      country: names.countries.get(row.country_code)?.name ?? row.country_code,
      city: row.city,
      declaredAt: row.declared_at,
      needsCheck: row.review_reasons.length > 0,
      thumbnailUrl: (row.photo && urls.get(row.photo.thumbnail_path)) ?? null,
    })),
    nextCursor: data.length > page.length && last ? encodeCursor([last.declared_at, last.id]) : null,
  };
}

export type QueueNeighbours = { previous: string | null; next: string | null };

/** Les fiches qui encadrent celle-ci dans la file, pour passer de l'une à l'autre. */
export async function queueNeighbours(
  viewer: CurrentUser,
  search: QueueSearch,
  current: { id: string; declaredAt: string },
): Promise<QueueNeighbours> {
  assertStaff(viewer);
  const supabase = await createServerSupabase();
  const forward = oldestFirst(search.statut);
  const position: Cursor = [current.declaredAt, current.id];

  const nearest = async (ascending: boolean) => {
    const { data, error } = await filtered(supabase, "id", search)
      .or(afterCursor("declared_at", position, ascending))
      .order("declared_at", { ascending })
      .order("id", { ascending })
      .limit(1);
    if (error) throw fromDatabase(error);
    return data[0]?.id ?? null;
  };

  const [next, previous] = await Promise.all([nearest(forward), nearest(!forward)]);
  return { previous, next };
}
