import "server-only";

import { countryReason, photoLocationReason, type ReviewReason } from "@/lib/geolocation/plantation-checks";
import { processPhoto, type ProcessedPhoto } from "@/lib/images/process";
import { AppError } from "@/lib/security/errors";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import type { UpdatePlantationInput } from "@/lib/validations/plantation";

import { fromDatabase, wasRefused } from "./errors";
import { getOwnPlantation } from "./get";
import { PENDING_BUCKET, pathsOf, removeFiles, removeStaleFiles, storePhoto } from "./photos";
import { assertKnownCountry, resolveTreeType } from "./references";
import type { OwnPlantation } from "./view";

type Stored = {
  country_code: string;
  latitude: number;
  longitude: number;
  review_reasons: string[];
};

function reasonsAfter(
  stored: Stored,
  input: Omit<UpdatePlantationInput, "photo_location">,
  // La position de la nouvelle photo : lue par le navigateur avant compression, ou dans le fichier.
  photo: Pick<ProcessedPhoto, "location"> | null,
) {
  const point = { latitude: input.latitude ?? stored.latitude, longitude: input.longitude ?? stored.longitude };
  // Sans nouvelle photo, il n'y a plus d'EXIF à relire : un signalement déjà posé reste.
  const fromPhoto: ReviewReason | null = photo
    ? photoLocationReason(point, photo.location)
    : stored.review_reasons.includes("photo_location_mismatch")
      ? "photo_location_mismatch"
      : null;
  return [countryReason(input.country_code ?? stored.country_code, point), fromPhoto].filter(
    (reason) => reason !== null,
  );
}

/**
 * Modifie une déclaration de cette personne, avec ou sans nouvelle photo, et la remet en attente
 * de modération. Possible tant qu'elle est en attente, refusée, ou qu'une correction est demandée.
 */
export async function updatePlantation(
  userId: string,
  id: string,
  input: UpdatePlantationInput,
  file: Uint8Array | null,
): Promise<OwnPlantation> {
  const { photo_location: photoLocation, ...content } = input;
  if (!file && Object.keys(content).length === 0) throw new AppError("VALIDATION_FAILED", { fields: ["body"] });

  const supabase = await createServerSupabase();
  const { data: stored, error } = await supabase
    .from("plantations")
    .select("status, correction_requested_at, updated_at, country_code, latitude, longitude, review_reasons")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw fromDatabase(error);
  if (!stored) throw new AppError("NOT_FOUND");
  // La même règle que `revise_plantation`, vérifiée ici pour ne pas traiter une photo pour rien.
  if (stored.status === "approved" || (stored.status === "flagged" && !stored.correction_requested_at)) {
    throw new AppError("CONFLICT");
  }

  const { tree_type_id, other_tree_label, ...fields } = content;
  let tree = {};
  if (tree_type_id !== undefined || other_tree_label !== undefined) {
    const { isOther, ...resolved } = await resolveTreeType(supabase, { tree_type_id, other_tree_label });
    // Passer à « Autre » sans libellé est refusé par la base, qui seule sait s'il y en a déjà un.
    tree = isOther ? resolved : { tree_type_id: resolved.tree_type_id };
  }
  if (input.country_code !== undefined) await assertKnownCountry(supabase, input.country_code);

  const photo = file ? await processPhoto(file) : null;
  const reasons = reasonsAfter(stored, content, photo && { location: photoLocation ?? photo.location });
  const stowed = photo ? await storePhoto(userId, id, photo) : null;

  const revision = await createAdminSupabase().rpc("revise_plantation", {
    p_id: id,
    p_user_id: userId,
    p_resubmit: false,
    p_content: { ...fields, ...tree },
    ...(stowed ? { p_photo: stowed } : {}),
    p_review_reasons: reasons,
    p_expected_updated_at: stored.updated_at,
  });

  if (revision.error) {
    if (stowed && wasRefused(revision.error)) await removeFiles(PENDING_BUCKET, pathsOf(stowed));
    throw fromDatabase(revision.error);
  }
  await removeStaleFiles(userId);

  return getOwnPlantation(userId, id);
}
