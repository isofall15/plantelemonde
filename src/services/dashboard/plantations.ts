import "server-only";

import { z } from "zod";

import type { Locale } from "@/i18n/locales";
import type { PlantationFields, StoredPhoto } from "@/lib/offline/draft";
import { AppError } from "@/lib/security/errors";
import { createPublicSupabase } from "@/lib/supabase/public";
import { canDelete, canRevise, displayStatus, type DisplayStatus } from "@/lib/utils/plantation-status";
import type { PlantationListSearch } from "@/lib/validations/dashboard";
import { formatCoordinate } from "@/lib/validations/plantation-form";
import { fromDatabase } from "@/services/plantations/errors";
import { getOwnPlantation } from "@/services/plantations/get";
import { listOwnPlantations } from "@/services/plantations/list";
import { nameIn } from "@/services/plantations/reference-lists";
import type { OwnPlantation } from "@/services/plantations/view";

/** Un arbre tel qu'une carte de l'espace personnel l'affiche, noms déjà traduits. */
export type PlantationSummary = {
  id: string;
  status: DisplayStatus;
  tree: string;
  country: string;
  city: string | null;
  plantedOn: string;
  photo: { thumbnailUrl: string; mediumUrl: string; width: number; height: number } | null;
};

export type PlantationDetails = PlantationSummary & {
  message: string | null;
  /** Motif du refus, ou ce qu'il est demandé de corriger. */
  moderationNote: string | null;
  canRevise: boolean;
  canDelete: boolean;
};

type Names = {
  trees: Map<number, { name: string; isOther: boolean }>;
  countries: Map<string, { name: string; continent: string }>;
  continents: Map<string, string>;
};

async function namesFor(rows: readonly OwnPlantation[], locale: Locale): Promise<Names> {
  if (rows.length === 0) return { trees: new Map(), countries: new Map(), continents: new Map() };

  const supabase = createPublicSupabase();
  const treeIds = [...new Set(rows.map((row) => row.tree_type_id))];
  const codes = [...new Set(rows.map((row) => row.country_code))];
  const [trees, countries, continents] = await Promise.all([
    supabase.from("tree_types").select("id, names, is_other").in("id", treeIds).limit(treeIds.length),
    supabase.from("countries").select("code, continent_code, names").in("code", codes).limit(codes.length),
    supabase.from("continents").select("code, names").limit(20),
  ]);
  if (trees.error) throw fromDatabase(trees.error);
  if (countries.error) throw fromDatabase(countries.error);
  if (continents.error) throw fromDatabase(continents.error);

  return {
    trees: new Map(trees.data.map((row) => [row.id, { name: nameIn(row.names, locale), isOther: row.is_other }])),
    countries: new Map(
      countries.data.map((row) => [row.code, { name: nameIn(row.names, locale), continent: row.continent_code }]),
    ),
    continents: new Map(continents.data.map((row) => [row.code, nameIn(row.names, locale)])),
  };
}

function summaryOf(row: OwnPlantation, names: Names): PlantationSummary {
  return {
    id: row.id,
    status: displayStatus(row),
    tree: row.other_tree_label ?? names.trees.get(row.tree_type_id)?.name ?? "",
    country: names.countries.get(row.country_code)?.name ?? row.country_code,
    city: row.city,
    plantedOn: row.planted_on,
    photo: row.photo && {
      thumbnailUrl: row.photo.thumbnail_url,
      mediumUrl: row.photo.medium_url,
      width: row.photo.width,
      height: row.photo.height,
    },
  };
}

export type PlantationSummaryPage = {
  items: PlantationSummary[];
  /** À remettre dans `suite` pour la page suivante ; `null` sur la dernière. */
  nextCursor: string | null;
};

/** Une page des arbres de cette personne, filtrée par état. Un curseur illisible rend la première page. */
export async function listPlantationSummaries(
  userId: string,
  search: PlantationListSearch,
  locale: Locale,
  pageSize?: number,
): Promise<PlantationSummaryPage> {
  const filter = search.statut ? { status: search.statut } : {};
  let page;
  try {
    page = await listOwnPlantations(userId, { ...filter, ...(search.suite ? { cursor: search.suite } : {}) }, pageSize);
  } catch (error) {
    if (!(search.suite && error instanceof AppError && error.code === "VALIDATION_FAILED")) throw error;
    page = await listOwnPlantations(userId, filter, pageSize);
  }

  const names = await namesFor(page.items, locale);
  return { items: page.items.map((row) => summaryOf(row, names)), nextCursor: page.next_cursor };
}

/** L'arbre de cette personne, ou `null` : il n'existe pas, ou il est à quelqu'un d'autre. */
async function findOwn(userId: string, id: string): Promise<OwnPlantation | null> {
  if (!z.uuid().safeParse(id).success) return null;
  try {
    return await getOwnPlantation(userId, id);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") return null;
    throw error;
  }
}

export async function getPlantationDetails(
  userId: string,
  id: string,
  locale: Locale,
): Promise<PlantationDetails | null> {
  const row = await findOwn(userId, id);
  if (!row) return null;

  return {
    ...summaryOf(row, await namesFor([row], locale)),
    message: row.message,
    moderationNote: row.status === "approved" ? null : row.moderation_note,
    canRevise: canRevise(row),
    canDelete: canDelete(row),
  };
}

export type RevisablePlantation =
  | { state: "missing" }
  /** L'arbre existe, mais son état ne permet pas de le corriger. */
  | { state: "locked" }
  | {
      state: "open";
      /** Les champs de l'assistant, remplis avec ce qui a été déclaré. */
      fields: PlantationFields;
      photo: StoredPhoto | null;
      /** Ce que la modération en a dit. */
      note: string | null;
    };

/** Ce qu'il faut à l'assistant « Planter un arbre » pour s'ouvrir sur un arbre à corriger. */
export async function getRevisablePlantation(
  userId: string,
  id: string,
  locale: Locale,
): Promise<RevisablePlantation> {
  const row = await findOwn(userId, id);
  if (!row) return { state: "missing" };
  if (!canRevise(row)) return { state: "locked" };

  const names = await namesFor([row], locale);
  const tree = names.trees.get(row.tree_type_id);
  const country = names.countries.get(row.country_code);
  return {
    state: "open",
    note: row.moderation_note,
    fields: {
      latitude: formatCoordinate(row.latitude, locale),
      longitude: formatCoordinate(row.longitude, locale),
      locationSource: row.location_source,
      accuracy: row.accuracy_m,
      treeTypeId: row.tree_type_id,
      treeName: tree?.name ?? "",
      treeIsOther: tree?.isOther ?? false,
      otherTreeLabel: row.other_tree_label ?? "",
      countryCode: row.country_code,
      countryName: country?.name ?? row.country_code,
      continentName: (country && names.continents.get(country.continent)) ?? "",
      city: row.city ?? "",
      plantedOn: row.planted_on,
      message: row.message ?? "",
    },
    photo: row.photo && { url: row.photo.medium_url, width: row.photo.width, height: row.photo.height },
  };
}
