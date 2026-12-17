import "server-only";

import { z } from "zod";

import type { Locale } from "@/i18n/locales";
import type { CurrentUser } from "@/lib/auth/current-user";
import { createServerSupabase } from "@/lib/supabase/server";
import { displayStatus, type DisplayStatus } from "@/lib/utils/plantation-status";
import { plantationStatuses } from "@/lib/validations/plantation";
import { fromDatabase } from "@/services/plantations/errors";
import { namesFor } from "@/services/plantations/names";
import { signedPhotoUrls } from "@/services/plantations/view";

import { assertStaff, isSuperadmin } from "./access";

// La fiche d'une déclaration pour l'équipe de modération : c'est le seul endroit où la position
// exacte d'un arbre est montrée à quelqu'un d'autre que son auteur.

type Client = Awaited<ReturnType<typeof createServerSupabase>>;

const HISTORY_SIZE = 30;

const reviewReasons = ["country_mismatch", "country_unknown", "photo_location_mismatch"] as const;
export type ReviewReason = (typeof reviewReasons)[number];

/** Ce qui peut avoir changé d'une version à l'autre, dans les mots de l'écran. */
const historyFields = {
  tree_type_id: "tree",
  other_tree_label: "tree",
  country_code: "country",
  city: "city",
  latitude: "position",
  longitude: "position",
  location_source: "position",
  accuracy_m: "position",
  planted_on: "date",
  message: "message",
  status: "status",
  moderation_note: "note",
  correction_requested_at: "status",
  primary_photo_id: "photo",
} as const;

export type HistoryField = (typeof historyFields)[keyof typeof historyFields];

export type HistoryEntry = {
  id: number;
  at: string;
  /** Qui a fait la modification : l'auteur de la déclaration, quelqu'un de l'équipe, ou personne de connu. */
  by: "planter" | "staff" | "unknown";
  /** Le nom de la personne de l'équipe, si son compte existe encore. */
  name: string | null;
  fields: HistoryField[];
  /** L'état d'avant, quand il a changé. */
  previousStatus: DisplayStatus | null;
};

export type ReviewDetails = {
  id: string;
  status: DisplayStatus;
  /** À renvoyer avec toute décision : elle est refusée si la déclaration a changé depuis. */
  seenAt: string;
  tree: string;
  country: string;
  city: string | null;
  plantedOn: string;
  declaredAt: string;
  message: string | null;
  moderationNote: string | null;
  position: { latitude: number; longitude: number; source: "gps" | "manual"; accuracyM: number | null };
  reasons: ReviewReason[];
  photo: { thumbnailUrl: string; mediumUrl: string; width: number; height: number } | null;
  /** `null` quand le compte de l'auteur a été supprimé. */
  planter: {
    id: string;
    name: string | null;
    city: string | null;
    memberSince: string;
    approvedTrees: number;
    suspended: boolean;
  } | null;
  history: HistoryEntry[];
  /** C'est l'arbre de la personne qui regarde. */
  own: boolean;
  /** Les décisions qui ont un sens dans l'état actuel. Le service de modération les revérifie. */
  can: { approve: boolean; reject: boolean; requestCorrection: boolean; flag: boolean };
};

const previousSchema = z.record(z.string(), z.unknown());
const statusSchema = z.enum(plantationStatuses);

export function fullName(person: { first_name: string | null; last_name: string | null }): string | null {
  return [person.first_name, person.last_name].filter(Boolean).join(" ") || null;
}

type HistoryRow = { id: number; actor_id: string | null; previous: unknown; created_at: string };

/**
 * Traduit les lignes d'historique, de la plus récente à la plus ancienne. Chaque ligne donne les
 * valeurs d'avant : pour dire « à corriger » plutôt que « refusé », on remonte depuis l'état actuel.
 */
export function readHistory(
  rows: readonly HistoryRow[],
  authorId: string | null,
  names: ReadonlyMap<string, string | null>,
  correctionRequestedAt: string | null,
): HistoryEntry[] {
  let correction: unknown = correctionRequestedAt;
  let status: unknown = null;

  return rows.map((row) => {
    const parsed = previousSchema.safeParse(row.previous);
    const previous = parsed.success ? parsed.data : {};
    if ("correction_requested_at" in previous) correction = previous.correction_requested_at;
    if ("status" in previous) status = previous.status;

    const before = statusSchema.safeParse(status);
    const fields = new Set(
      Object.keys(previous).flatMap((key) =>
        Object.hasOwn(historyFields, key) ? [historyFields[key as keyof typeof historyFields]] : [],
      ),
    );
    const by = row.actor_id === null ? "unknown" : row.actor_id === authorId ? "planter" : "staff";

    return {
      id: row.id,
      at: row.created_at,
      by,
      name: by === "staff" ? (names.get(row.actor_id!) ?? null) : null,
      fields: [...fields],
      previousStatus:
        "status" in previous && before.success
          ? displayStatus({
              status: before.data,
              correction_requested_at: typeof correction === "string" ? correction : null,
            })
          : null,
    };
  });
}

async function namesOf(supabase: Client, ids: readonly string[]): Promise<Map<string, string | null>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, first_name, last_name")
    .in("id", [...ids])
    .limit(ids.length);
  if (error) throw fromDatabase(error);
  return new Map(data.map((row) => [row.id, fullName(row)]));
}

async function planterOf(supabase: Client, userId: string | null): Promise<ReviewDetails["planter"]> {
  if (!userId) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select("id, first_name, last_name, city, status, approved_trees_count, created_at")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw fromDatabase(error);
  if (!data) return null;

  return {
    id: data.id,
    name: fullName(data),
    city: data.city,
    memberSince: data.created_at,
    approvedTrees: data.approved_trees_count,
    suspended: data.status === "suspended",
  };
}

/** La fiche de cette déclaration, ou `null` si elle n'existe pas. */
export async function getReviewDetails(
  viewer: CurrentUser,
  id: string,
  locale: Locale,
): Promise<ReviewDetails | null> {
  assertStaff(viewer);
  if (!z.uuid().safeParse(id).success) return null;

  const supabase = await createServerSupabase();
  const { data: row, error } = await supabase
    .from("plantations")
    .select(
      "id, user_id, status, tree_type_id, other_tree_label, country_code, city, latitude, longitude, location_source, accuracy_m, planted_on, message, moderation_note, correction_requested_at, declared_at, updated_at, review_reasons, photo:plantation_photos!plantations_primary_photo_fk(thumbnail_path, medium_path, width, height)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw fromDatabase(error);
  if (!row) return null;

  const [urls, names, planter, history] = await Promise.all([
    signedPhotoUrls(supabase, row.photo ? [row.photo.thumbnail_path, row.photo.medium_path] : []),
    namesFor([row], locale),
    planterOf(supabase, row.user_id),
    supabase
      .from("plantation_history")
      .select("id, actor_id, previous, created_at")
      .eq("plantation_id", id)
      .order("id", { ascending: false })
      .limit(HISTORY_SIZE),
  ]);
  if (history.error) throw fromDatabase(history.error);

  const actors = [...new Set(history.data.flatMap((entry) => (entry.actor_id ? [entry.actor_id] : [])))].filter(
    (actor) => actor !== row.user_id,
  );

  const status = displayStatus(row);
  const own = row.user_id === viewer.id;
  const thumbnailUrl = row.photo && urls.get(row.photo.thumbnail_path);
  const mediumUrl = row.photo && urls.get(row.photo.medium_path);

  return {
    id: row.id,
    status,
    seenAt: row.updated_at,
    tree: row.other_tree_label ?? names.trees.get(row.tree_type_id)?.name ?? "",
    country: names.countries.get(row.country_code)?.name ?? row.country_code,
    city: row.city,
    plantedOn: row.planted_on,
    declaredAt: row.declared_at,
    message: row.message,
    moderationNote: row.moderation_note,
    position: {
      latitude: row.latitude,
      longitude: row.longitude,
      source: row.location_source,
      accuracyM: row.accuracy_m,
    },
    reasons: reviewReasons.filter((reason) => row.review_reasons.includes(reason)),
    photo:
      row.photo && thumbnailUrl && mediumUrl
        ? { thumbnailUrl, mediumUrl, width: row.photo.width, height: row.photo.height }
        : null,
    planter,
    history: readHistory(history.data, row.user_id, await namesOf(supabase, actors), row.correction_requested_at),
    own,
    can: {
      approve: status !== "approved" && row.photo !== null && (!own || isSuperadmin(viewer)),
      reject: status !== "rejected",
      requestCorrection: status !== "correction",
      flag: status !== "flagged",
    },
  };
}
