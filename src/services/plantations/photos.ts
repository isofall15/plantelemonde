import "server-only";

import { randomUUID } from "node:crypto";

import { PUBLIC_BUCKET } from "@/constants/storage";
import type { ProcessedPhoto } from "@/lib/images/process";
import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import { createAdminSupabase } from "@/lib/supabase/admin";

// Les fichiers des photos. Cycle de vie : docs/ARCHITECTURE.md, section 5.2.

export const PENDING_BUCKET = "plantation-pending";
export { PUBLIC_BUCKET };

type Bucket = typeof PENDING_BUCKET | typeof PUBLIC_BUCKET;

type PhotoPaths = { storage_path: string; thumbnail_path: string; medium_path: string };

/** Une ligne de `plantation_photos`, sans ses identifiants. */
export type StoredPhoto = PhotoPaths & {
  dominant_color: string;
  width: number;
  height: number;
  size_bytes: number;
};

export function pathsOf(photo: PhotoPaths): string[] {
  return [...new Set([photo.storage_path, photo.thumbnail_path, photo.medium_path])];
}

/**
 * Supprime des fichiers, sans faire échouer l'appelant : ce qui l'amène ici a déjà réussi ou
 * déjà échoué. Un échec est signalé dans les journaux.
 */
export async function removeFiles(bucket: Bucket, paths: readonly string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await createAdminSupabase().storage.from(bucket).remove([...paths]);
  if (error) logger.error("plantation.files_not_removed", { bucket, paths, error });
}

/** Dépose les deux variantes d'une photo, en attente de modération, sous un nom tiré au hasard. */
export async function storePhoto(userId: string, plantationId: string, photo: ProcessedPhoto): Promise<StoredPhoto> {
  const name = `${userId}/${plantationId}/${randomUUID()}`;
  const medium = `${name}-960.webp`;
  const thumbnail = `${name}-480.webp`;

  const bucket = createAdminSupabase().storage.from(PENDING_BUCKET);
  const options = { contentType: "image/webp", cacheControl: "31536000" };
  const results = await Promise.all([
    bucket.upload(medium, photo.medium, options),
    bucket.upload(thumbnail, photo.thumbnail, options),
  ]);

  const failure = results.find((result) => result.error)?.error;
  if (failure) {
    await removeFiles(PENDING_BUCKET, [medium, thumbnail]);
    throw new AppError("SERVICE_UNAVAILABLE", { message: "dépôt de la photo impossible", cause: failure });
  }

  return {
    storage_path: medium,
    thumbnail_path: thumbnail,
    medium_path: medium,
    dominant_color: photo.dominantColor,
    width: photo.width,
    height: photo.height,
    size_bytes: photo.medium.byteLength,
  };
}

const alreadyThere = (error: { message: string }) => /already exists|duplicate/i.test(error.message);

/** Copie des fichiers en attente vers le bucket public, au même chemin. Rejouable. */
export async function publishFiles(paths: readonly string[]): Promise<void> {
  const bucket = createAdminSupabase().storage.from(PENDING_BUCKET);
  for (const path of paths) {
    const { error } = await bucket.copy(path, path, { destinationBucket: PUBLIC_BUCKET });
    if (error && !alreadyThere(error)) {
      throw new AppError("SERVICE_UNAVAILABLE", { message: "publication de la photo impossible", cause: error });
    }
  }
}

/** Retire du bucket public toutes les photos d'une plantation, la principale comme les anciennes. */
export async function unpublishPlantation(plantationId: string): Promise<void> {
  const { data, error } = await createAdminSupabase()
    .from("plantation_photos")
    .select("storage_path, thumbnail_path, medium_path")
    .eq("plantation_id", plantationId)
    .limit(500);
  if (error) {
    logger.error("plantation.files_not_removed", { bucket: PUBLIC_BUCKET, plantationId, error });
    return;
  }
  await removeFiles(PUBLIC_BUCKET, data.flatMap(pathsOf));
}

/**
 * Retire du dossier d'une personne les fichiers de plus de 24 heures qui ne sont la photo de rien :
 * dépôts faits hors de l'API, ou envois interrompus entre le dépôt et l'écriture en base.
 */
export async function removeStaleFiles(userId: string): Promise<void> {
  const { data, error } = await createAdminSupabase().rpc("stale_pending_files", { p_user_id: userId, p_limit: 50 });
  if (error) {
    logger.warn("plantation.stale_files_not_listed", { error });
    return;
  }
  await removeFiles(PENDING_BUCKET, data);
}
