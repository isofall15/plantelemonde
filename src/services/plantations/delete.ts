import "server-only";

import { AppError } from "@/lib/security/errors";
import { createServerSupabase } from "@/lib/supabase/server";

import { fromDatabase } from "./errors";
import { PENDING_BUCKET, PUBLIC_BUCKET, pathsOf, removeFiles } from "./photos";

/** Supprime une déclaration de cette personne, tant qu'elle n'est pas approuvée, avec ses fichiers. */
export async function deletePlantation(userId: string, id: string): Promise<void> {
  const supabase = await createServerSupabase();
  const found = await supabase
    .from("plantations")
    .select("status, photos:plantation_photos!plantation_photos_plantation_id_fkey(storage_path, thumbnail_path, medium_path)")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (found.error) throw fromDatabase(found.error);
  if (!found.data) throw new AppError("NOT_FOUND");
  if (found.data.status === "approved") throw new AppError("CONFLICT");

  // Avec la session de la personne : si une approbation arrive entre-temps, la RLS refuse.
  const removed = await supabase.from("plantations").delete().eq("id", id).eq("user_id", userId).select("id");
  if (removed.error) throw fromDatabase(removed.error);
  if (removed.data.length === 0) throw new AppError("CONFLICT");

  // Les lignes des photos sont parties en cascade, pas les fichiers.
  const files = found.data.photos.flatMap(pathsOf);
  await Promise.all([removeFiles(PENDING_BUCKET, files), removeFiles(PUBLIC_BUCKET, files)]);
}
