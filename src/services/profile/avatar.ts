import "server-only";

import { randomUUID } from "node:crypto";

import { AVATAR_BUCKET } from "@/constants/storage";
import { processAvatar } from "@/lib/images/process";
import { AppError } from "@/lib/security/errors";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createPublicSupabase } from "@/lib/supabase/public";
import { createServerSupabase } from "@/lib/supabase/server";
import { fromDatabase } from "@/services/plantations/errors";

import { removeFolder } from "./folders";

export { AVATAR_BUCKET };

/** Adresse publique d'une photo de profil, à partir de son chemin dans le bucket. */
export function avatarUrl(path: string): string {
  return createPublicSupabase().storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl;
}

// Avec la session de la personne : la RLS ne lui ouvre que sa propre ligne.
async function writePath(userId: string, path: string | null): Promise<void> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("profiles").update({ avatar_path: path }).eq("id", userId).select("id");
  if (error) throw fromDatabase(error);
  if (data.length === 0) throw new AppError("FORBIDDEN", { message: "profil non modifiable" });
}

/**
 * Enregistre la photo de profil de cette personne, ré-encodée, à la place de la précédente. Le
 * bucket n'accepte d'écriture que du serveur.
 */
export async function saveAvatar(userId: string, bytes: Uint8Array): Promise<{ url: string }> {
  const image = await processAvatar(bytes);

  // Un nom neuf à chaque photo : l'ancienne adresse est gardée en cache par les navigateurs.
  const path = `${userId}/${randomUUID()}.webp`;
  const bucket = createAdminSupabase().storage.from(AVATAR_BUCKET);
  const stored = await bucket.upload(path, image, { contentType: "image/webp", cacheControl: "31536000" });
  if (stored.error) {
    throw new AppError("SERVICE_UNAVAILABLE", { message: "dépôt de la photo de profil impossible", cause: stored.error });
  }

  try {
    await writePath(userId, path);
  } catch (error) {
    await bucket.remove([path]);
    throw error;
  }

  await removeFolder(AVATAR_BUCKET, userId, path);
  return { url: avatarUrl(path) };
}

/** Retire la photo de profil de cette personne, et ses fichiers. */
export async function removeAvatar(userId: string): Promise<void> {
  await writePath(userId, null);
  await removeFolder(AVATAR_BUCKET, userId);
}
