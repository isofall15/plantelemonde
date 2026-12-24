import "server-only";

// Les photos d'un produit : ré-encodées, puis déposées par le serveur dans un bucket public, sous
// `propriétaire/produit/`. La suppression d'un compte efface ce dossier avec les autres.

import { randomUUID } from "node:crypto";

import { PRODUCT_PHOTO_BUCKET } from "@/constants/storage";
import { cardPhoto } from "@/lib/gallery/images";
import type { CardPhoto } from "@/lib/gallery/types";
import type { ProcessedPhoto } from "@/lib/images/process";
import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createPublicSupabase } from "@/lib/supabase/public";
import { fromDatabase } from "@/services/plantations/errors";

export type PhotoColumns = {
  thumbnail_path: string;
  medium_path: string;
  width: number;
  height: number;
  dominant_color: string;
};

/** Traduit des chemins en adresses publiques : un seul client pour toute une page. */
export function photoLinks(): (path: string) => string {
  const storage = createPublicSupabase().storage.from(PRODUCT_PHOTO_BUCKET);
  return (path) => storage.getPublicUrl(path).data.publicUrl;
}

export function toPhoto(row: PhotoColumns, publicUrl: (path: string) => string): CardPhoto {
  return cardPhoto(
    {
      thumbnailPath: row.thumbnail_path,
      mediumPath: row.medium_path,
      width: row.width,
      height: row.height,
      color: row.dominant_color,
    },
    publicUrl,
  );
}

export async function removePhotoFiles(rows: readonly Pick<PhotoColumns, "thumbnail_path" | "medium_path">[]) {
  const paths = rows.flatMap((row) => [row.thumbnail_path, row.medium_path]);
  if (paths.length === 0) return;
  const { error } = await createAdminSupabase().storage.from(PRODUCT_PHOTO_BUCKET).remove(paths);
  // Un fichier resté là n'est montré nulle part : l'échec se note, sans faire échouer la demande.
  if (error) logger.warn("product.photos_not_removed", { error });
}

/**
 * Dépose les deux variantes d'une photo et l'inscrit à sa place. L'appelant a déjà vérifié que le
 * produit est à cette personne.
 */
export async function storePhoto(
  ownerId: string,
  productId: string,
  position: number,
  image: ProcessedPhoto,
): Promise<void> {
  const admin = createAdminSupabase();
  const storage = admin.storage.from(PRODUCT_PHOTO_BUCKET);
  // Un nom neuf à chaque photo : les navigateurs gardent l'ancienne adresse en cache.
  const name = `${ownerId}/${productId}/${randomUUID()}`;
  const row = { thumbnail_path: `${name}-480.webp`, medium_path: `${name}-960.webp` };
  const options = { contentType: "image/webp", cacheControl: "31536000" };

  const uploads = await Promise.all([
    storage.upload(row.thumbnail_path, image.thumbnail, options),
    storage.upload(row.medium_path, image.medium, options),
  ]);
  const failed = uploads.find((upload) => upload.error);
  if (failed) {
    await removePhotoFiles([row]);
    throw new AppError("SERVICE_UNAVAILABLE", { message: "dépôt d'une photo impossible", cause: failed.error });
  }

  const { error } = await admin.from("product_photos").insert({
    product_id: productId,
    position,
    ...row,
    width: image.width,
    height: image.height,
    dominant_color: image.dominantColor,
  });
  if (error) {
    await removePhotoFiles([row]);
    throw fromDatabase(error);
  }
}

/** Les fichiers des produits d'une boutique, à relever avant de la fermer : les lignes partent avec elle. */
export async function shopPhotoFiles(shopId: string): Promise<PhotoColumns[]> {
  const { data, error } = await createAdminSupabase()
    .from("product_photos")
    .select("thumbnail_path, medium_path, width, height, dominant_color, products!inner(shop_id)")
    .eq("products.shop_id", shopId)
    // Quinze produits de deux photos, et les produits suspendus ou refusés d'avant.
    .limit(500);
  if (error) throw fromDatabase(error);
  return data ?? [];
}
