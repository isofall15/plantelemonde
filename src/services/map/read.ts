import "server-only";

// Lecture publique de la carte : clé anonyme, sans session. Ne sort d'ici que ce que la base accepte
// de montrer à un visiteur, c'est-à-dire les arbres approuvés et leur position arrondie.

import { z } from "zod";

import { plantationLimits } from "@/constants/limits";
import { mapLimits } from "@/constants/map";
import type { CityMatch, MapTree, MapView } from "@/lib/map/types";
import { AppError } from "@/lib/security/errors";
import { createPublicSupabase } from "@/lib/supabase/public";
import type { MapViewQuery } from "@/lib/validations/map";
import { PUBLIC_BUCKET } from "@/services/plantations/photos";

const TIMEOUT_MS = 10_000;

/**
 * Ce que le CDN peut garder de chaque réponse, en secondes. Court : un arbre retiré ou un compte
 * suspendu doit quitter la carte en quelques minutes.
 */
export const mapCache = {
  view: { seconds: 60, staleSeconds: 120 },
  tree: { seconds: 60, staleSeconds: 120 },
  cities: { seconds: 300, staleSeconds: 600 },
};

/** Code de PostgreSQL pour « valeur de paramètre invalide », levé par `plantations_in_bbox`. */
const INVALID_PARAMETER = "22023";

const count = z.number().int().nonnegative();
const coordinate = z.number();
const latest = z.array(
  z.tuple([z.uuid(), z.number().int(), z.string().nullable(), z.string(), z.string().nullable(), z.iso.date()]),
);
const viewSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("points"), total: count, items: z.array(z.tuple([z.uuid(), coordinate, coordinate])), latest }),
  z.object({ mode: z.literal("cells"), total: count, items: z.array(z.tuple([coordinate, coordinate, count])), latest }),
]);
const citiesSchema = z.array(z.tuple([z.string(), z.string(), coordinate, coordinate]));

function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data);
  if (!result.success) throw new AppError("INTERNAL", { cause: result.error });
  return result.data;
}

/** Les arbres d'une emprise : en points de près, en groupes de loin ou en mode économie de données. */
export async function readMapView({ bbox, zoom, saver, recent, ...filters }: MapViewQuery): Promise<MapView> {
  const [west, south, east, north] = bbox;
  const { data, error } = await createPublicSupabase()
    .rpc("plantations_in_bbox", {
      min_lon: west,
      min_lat: south,
      max_lon: east,
      max_lat: north,
      zoom,
      filters: { ...filters, ...(recent ? { recent: true } : {}), ...(saver ? { aggregate: true } : {}) },
      max_results: saver ? mapLimits.saverMaxResults : mapLimits.maxResults,
    })
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) {
    if (error.code === INVALID_PARAMETER) throw new AppError("VALIDATION_FAILED", { fields: ["query.bbox"] });
    throw new AppError("INTERNAL", { cause: error });
  }
  return parse(viewSchema, data);
}

function thumbnailOf(path: string | null, width: number | null, height: number | null): MapTree["photo"] {
  if (!path || !width || !height) return null;
  // `width` et `height` sont ceux de la variante moyenne : la miniature a les mêmes proportions.
  const thumbnailWidth = Math.min(plantationLimits.thumbnailWidth, width);
  return {
    src: createPublicSupabase().storage.from(PUBLIC_BUCKET).getPublicUrl(path).data.publicUrl,
    width: thumbnailWidth,
    height: Math.max(1, Math.round((thumbnailWidth * height) / width)),
  };
}

/** La fiche d'un arbre approuvé. Tout autre identifiant est « introuvable », sans distinction. */
export async function readMapTree(id: string): Promise<MapTree> {
  const { data, error } = await createPublicSupabase()
    .from("public_plantations")
    .select(
      "tree_type_id, other_tree_label, country_code, city, planted_on, message, " +
        "planter_id, planter_first_name, planter_last_name, photo_thumbnail_path, photo_width, photo_height",
    )
    .eq("id", id)
    .limit(1)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
    .maybeSingle<{
      tree_type_id: number;
      other_tree_label: string | null;
      country_code: string;
      city: string | null;
      planted_on: string;
      message: string | null;
      planter_id: string | null;
      planter_first_name: string | null;
      planter_last_name: string | null;
      photo_thumbnail_path: string | null;
      photo_width: number | null;
      photo_height: number | null;
    }>();
  if (error) throw new AppError("INTERNAL", { cause: error });
  if (!data) throw new AppError("NOT_FOUND");

  const planter = [data.planter_first_name, data.planter_last_name].filter(Boolean).join(" ");
  return {
    id,
    treeType: data.tree_type_id,
    other: data.other_tree_label,
    country: data.country_code,
    city: data.city,
    plantedOn: data.planted_on,
    message: data.message,
    planter: planter || null,
    // Sans nom à afficher, il n'y a rien à rendre cliquable.
    planterId: planter ? data.planter_id : null,
    photo: thumbnailOf(data.photo_thumbnail_path, data.photo_width, data.photo_height),
  };
}

/** Les villes déjà plantées dont le nom commence par `query`. */
export async function searchCities(query: string): Promise<readonly CityMatch[]> {
  const { data, error } = await createPublicSupabase()
    .rpc("map_cities", { query })
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw new AppError("INTERNAL", { cause: error });
  return parse(citiesSchema, data);
}
