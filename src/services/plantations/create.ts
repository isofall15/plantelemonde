import "server-only";

import { randomUUID } from "node:crypto";

import { countryReason, photoLocationReason } from "@/lib/geolocation/plantation-checks";
import { processPhoto } from "@/lib/images/process";
import { AppError } from "@/lib/security/errors";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { readSettings } from "@/services/settings/read";
import type { CreatePlantationInput } from "@/lib/validations/plantation";

import { fromDatabase, wasRefused } from "./errors";
import { getOwnPlantation } from "./get";
import { PENDING_BUCKET, pathsOf, removeFiles, removeStaleFiles, storePhoto } from "./photos";
import { assertKnownCountry, resolveTreeType } from "./references";
import type { OwnPlantation } from "./view";

type Client = Awaited<ReturnType<typeof createServerSupabase>>;

/** Refuse avant de traiter la photo. La base recompte, sous verrou, au moment d'écrire. */
async function assertRoomToday(supabase: Client, userId: string): Promise<void> {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count, error } = await supabase
    .from("plantations")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gt("declared_at", since);

  if (error) throw fromDatabase(error);
  const limit = (await readSettings())["plantations.daily_limit"];
  if ((count ?? 0) >= limit) throw new AppError("RATE_LIMITED", { retryAfterSeconds: 3600 });
}

export type CreatedPlantation = {
  plantation: OwnPlantation;
  /** Faux quand cet envoi avait déjà été reçu : la déclaration existante est rendue. */
  created: boolean;
};

/**
 * Enregistre la déclaration d'un arbre et sa photo, en attente de modération.
 *
 * Idempotent sur (personne, `client_id`) : un envoi rejoué après une coupure rend la déclaration
 * déjà enregistrée, sans traiter ni déposer la photo une seconde fois.
 */
export async function createPlantation(
  userId: string,
  input: CreatePlantationInput,
  file: Uint8Array,
): Promise<CreatedPlantation> {
  const supabase = await createServerSupabase();

  const existing = await supabase
    .from("plantations")
    .select("id")
    .eq("user_id", userId)
    .eq("client_id", input.client_id)
    .maybeSingle();
  if (existing.error) throw fromDatabase(existing.error);
  if (existing.data) return { plantation: await getOwnPlantation(userId, existing.data.id), created: false };

  await assertRoomToday(supabase, userId);
  const [tree] = await Promise.all([
    resolveTreeType(supabase, input),
    assertKnownCountry(supabase, input.country_code),
  ]);
  if (tree.isOther && input.other_tree_label === undefined) {
    throw new AppError("VALIDATION_FAILED", { fields: ["body.other_tree_label"] });
  }

  const photo = await processPhoto(file);
  const reasons = [
    countryReason(input.country_code, input),
    // Le navigateur compresse la photo, ce qui efface son EXIF : il joint alors ce qu'il y a lu.
    photoLocationReason(input, photo.location ?? input.photo_location ?? null),
  ].filter((reason) => reason !== null);

  // L'identifiant est tiré avant le dépôt : il est dans le chemin des fichiers.
  const id = randomUUID();
  const stored = await storePhoto(userId, id, photo);

  const { data, error } = await createAdminSupabase().rpc("create_plantation", {
    p_id: id,
    p_user_id: userId,
    p_content: {
      client_id: input.client_id,
      tree_type_id: tree.tree_type_id,
      other_tree_label: input.other_tree_label ?? null,
      country_code: input.country_code,
      city: input.city ?? null,
      latitude: input.latitude,
      longitude: input.longitude,
      location_source: input.location_source,
      accuracy_m: input.accuracy_m ?? null,
      planted_on: input.planted_on,
      message: input.message ?? null,
    },
    p_photo: stored,
    p_review_reasons: reasons,
  });

  if (error) {
    if (wasRefused(error)) await removeFiles(PENDING_BUCKET, pathsOf(stored));
    throw fromDatabase(error);
  }
  const outcome = data[0];
  if (!outcome) throw new AppError("SERVICE_UNAVAILABLE", { message: "create_plantation n'a rien rendu" });

  // Le même envoi est arrivé deux fois en même temps, et l'autre a gagné : ses fichiers suffisent.
  if (!outcome.created) await removeFiles(PENDING_BUCKET, pathsOf(stored));
  await removeStaleFiles(userId);

  return { plantation: await getOwnPlantation(userId, outcome.declaration_id), created: outcome.created };
}
