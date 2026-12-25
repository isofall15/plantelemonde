import "server-only";

// Le logo d'une boutique : ré-encodé, puis déposé par le serveur dans un bucket public.

import { randomUUID } from "node:crypto";

import { SHOP_LOGO_BUCKET } from "@/constants/storage";
import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createPublicSupabase } from "@/lib/supabase/public";
import { fromDatabase } from "@/services/plantations/errors";

export function logoUrl(path: string | null): string | null {
  return path ? createPublicSupabase().storage.from(SHOP_LOGO_BUCKET).getPublicUrl(path).data.publicUrl : null;
}

async function removeLogo(path: string): Promise<boolean> {
  const { error } = await createAdminSupabase().storage.from(SHOP_LOGO_BUCKET).remove([path]);
  // Un fichier resté là n'est montré nulle part : l'échec se note, sans faire échouer la demande.
  if (error) logger.warn("shop.logo_not_removed", { error });
  return !error;
}

/**
 * Efface le logo d'une boutique qui vient d'être fermée : elle ne se rouvre pas, et `storeLogo` n'y
 * écrit plus. Si le stockage refuse, le chemin reste noté sur la ligne, pour retrouver le fichier.
 */
export async function dropLogo(shopId: string): Promise<void> {
  const admin = createAdminSupabase();
  const found = await admin.from("shops").select("logo_path").eq("id", shopId).eq("status", "closed").maybeSingle();
  if (found.error) logger.warn("shop.logo_not_removed", { error: found.error });
  if (!found.data?.logo_path || !(await removeLogo(found.data.logo_path))) return;
  const cleared = await admin.from("shops").update({ logo_path: null }).eq("id", shopId).eq("status", "closed");
  if (cleared.error) logger.warn("shop.logo_not_cleared", { error: cleared.error });
}

/**
 * Remplace le logo d'une boutique. L'appelant a déjà vérifié qu'elle est à cette personne ;
 * l'écriture le vérifie de nouveau.
 */
export async function storeLogo(ownerId: string, shopId: string, image: Buffer): Promise<void> {
  const admin = createAdminSupabase();
  // Un nom neuf à chaque logo : l'ancienne adresse est gardée en cache par les navigateurs.
  const path = `${ownerId}/${shopId}-${randomUUID()}.webp`;
  const stored = await admin.storage
    .from(SHOP_LOGO_BUCKET)
    .upload(path, image, { contentType: "image/webp", cacheControl: "31536000" });
  if (stored.error) {
    throw new AppError("SERVICE_UNAVAILABLE", { message: "dépôt du logo impossible", cause: stored.error });
  }

  const previous = await admin.from("shops").select("logo_path").eq("id", shopId).eq("owner_id", ownerId).maybeSingle();
  // Une fermeture a pu passer pendant le dépôt : une boutique fermée ne reprend pas de logo.
  const written = await admin
    .from("shops")
    .update({ logo_path: path })
    .eq("id", shopId)
    .eq("owner_id", ownerId)
    .neq("status", "closed")
    .select("id");
  const error = previous.error ?? written.error;
  // Une liste vide : la boutique est fermée (ou n’est pas à cette personne), rien n’a été écrit.
  if (error || written.data?.length === 0) {
    await removeLogo(path);
    throw error ? fromDatabase(error) : new AppError("NOT_FOUND", { message: "aucune boutique où poser ce logo" });
  }
  if (previous.data?.logo_path) await removeLogo(previous.data.logo_path);
}
