import "server-only";

import { plantationLimits } from "@/constants/limits";
import { AppError } from "@/lib/security/errors";
import type { createServerSupabase } from "@/lib/supabase/server";
import type { Database } from "@/types/supabase";

import { PENDING_BUCKET } from "./photos";

type Client = Awaited<ReturnType<typeof createServerSupabase>>;

type PlantationRow = Database["public"]["Tables"]["plantations"]["Row"];
type PhotoRow = Database["public"]["Tables"]["plantation_photos"]["Row"];

/**
 * Ce que l'API rend d'une déclaration à son auteur. La liste est fermée : ni `user_id`, ni qui a
 * approuvé, ni les signalements destinés à la modération, ni les chemins de stockage.
 */
export const ownColumns =
  "id, client_id, status, tree_type_id, other_tree_label, country_code, city, latitude, longitude, location_source, accuracy_m, planted_on, message, moderation_note, correction_requested_at, declared_at, approved_at, updated_at, photo:plantation_photos!plantations_primary_photo_fk(thumbnail_path, medium_path, dominant_color, width, height)" as const;

type OwnRow = Pick<
  PlantationRow,
  | "id"
  | "client_id"
  | "status"
  | "tree_type_id"
  | "other_tree_label"
  | "country_code"
  | "city"
  | "latitude"
  | "longitude"
  | "location_source"
  | "accuracy_m"
  | "planted_on"
  | "message"
  | "moderation_note"
  | "correction_requested_at"
  | "declared_at"
  | "approved_at"
  | "updated_at"
> & {
  photo: Pick<PhotoRow, "thumbnail_path" | "medium_path" | "dominant_color" | "width" | "height"> | null;
};

export type OwnPlantation = Omit<OwnRow, "photo"> & {
  photo: {
    /** Adresses signées, valables quelques minutes : la photo n'est pas forcément publiée. */
    thumbnail_url: string;
    medium_url: string;
    dominant_color: string | null;
    width: number;
    height: number;
  } | null;
};

/**
 * Adresses signées de photos en attente, en un seul appel. Avec la session de la personne : la
 * politique du bucket ne signe que ses propres fichiers, ou tous pour l'équipe de modération.
 */
export async function signedPhotoUrls(supabase: Client, paths: readonly string[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  if (paths.length === 0) return urls;

  const { data, error } = await supabase.storage
    .from(PENDING_BUCKET)
    .createSignedUrls([...paths], plantationLimits.signedUrlSeconds);
  if (error) throw new AppError("SERVICE_UNAVAILABLE", { message: "adresses des photos impossibles", cause: error });
  for (const item of data) {
    if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl);
  }
  return urls;
}

/** Remplace les chemins des photos par des adresses signées, en un seul appel pour toute la page. */
export async function withSignedPhotos(supabase: Client, rows: readonly OwnRow[]): Promise<OwnPlantation[]> {
  const urls = await signedPhotoUrls(
    supabase,
    rows.flatMap(({ photo }) => (photo ? [photo.thumbnail_path, photo.medium_path] : [])),
  );

  return rows.map(({ photo, ...row }) => {
    const thumbnail = photo && urls.get(photo.thumbnail_path);
    const medium = photo && urls.get(photo.medium_path);
    return {
      ...row,
      photo:
        photo && thumbnail && medium
          ? {
              thumbnail_url: thumbnail,
              medium_url: medium,
              dominant_color: photo.dominant_color,
              width: photo.width,
              height: photo.height,
            }
          : null,
    };
  });
}
