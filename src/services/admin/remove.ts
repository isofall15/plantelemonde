import "server-only";

import { revalidateTag } from "next/cache";

import { cacheTags } from "@/constants/cache-tags";
import type { CurrentUser } from "@/lib/auth/current-user";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import type { RemovePlantationInput } from "@/lib/validations/admin";
import { fromDatabase } from "@/services/plantations/errors";
import { PENDING_BUCKET, PUBLIC_BUCKET, pathsOf, removeFiles } from "@/services/plantations/photos";

import { assertStaff } from "./access";

async function notifyPlanter(userId: string | null, plantationId: string, reason: string): Promise<void> {
  if (!userId) return;
  // La déclaration n'existera plus : le motif voyage avec la notification, seul endroit où le lire.
  const { error } = await createAdminSupabase()
    .from("notifications")
    .insert({ user_id: userId, type: "plantation.removed", payload: { reason } });
  if (error) logger.error("plantation.notification_failed", { plantationId, type: "plantation.removed", error });
}

/**
 * Supprime une publication frauduleuse, approuvée ou non, avec ses photos. Ça ne se défait pas.
 *
 * La déclaration est lue avec la session de la personne qui modère, donc sous la RLS. La
 * suppression passe par une fonction réservée au serveur, qui revérifie son rôle.
 */
export async function removePlantation(
  actor: CurrentUser,
  input: RemovePlantationInput,
  headers: Headers,
): Promise<void> {
  assertStaff(actor);

  const supabase = await createServerSupabase();
  const found = await supabase
    .from("plantations")
    .select(
      "status, user_id, photos:plantation_photos!plantation_photos_plantation_id_fkey(storage_path, thumbnail_path, medium_path)",
    )
    .eq("id", input.id)
    .maybeSingle();
  if (found.error) throw fromDatabase(found.error);
  if (!found.data) throw new AppError("NOT_FOUND");

  // Rien n'est supprimé si la déclaration a changé depuis qu'elle a été affichée.
  const removed = await createAdminSupabase().rpc("remove_plantation", {
    p_id: input.id,
    p_actor_id: actor.id,
    p_seen_at: input.seen_at,
  });
  if (removed.error) throw fromDatabase(removed.error);
  if (!removed.data) throw new AppError("CONFLICT");

  // Les lignes des photos sont parties en cascade, pas les fichiers. Les compteurs suivent par déclencheur.
  const files = found.data.photos.flatMap(pathsOf);
  await Promise.all([removeFiles(PENDING_BUCKET, files), removeFiles(PUBLIC_BUCKET, files)]);

  if (found.data.status === "approved") {
    revalidateTag(cacheTags.statistics, { expire: 0 });
    revalidateTag(cacheTags.map, { expire: 0 });
  }

  await Promise.all([
    notifyPlanter(found.data.user_id, input.id, input.reason),
    recordAudit({
      action: "plantation.remove",
      entity: "plantation",
      entityId: input.id,
      actorId: actor.id,
      headers,
      metadata: { from: found.data.status, reason: input.reason },
    }),
  ]);
}
