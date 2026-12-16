import "server-only";

import { AppError } from "@/lib/security/errors";
import { createServerSupabase } from "@/lib/supabase/server";

import { fromDatabase } from "./errors";
import { ownColumns, withSignedPhotos, type OwnPlantation } from "./view";

/**
 * Une déclaration de cette personne. Celle d'un autre n'existe pas ici, pas même pour la
 * modération : le filtre sur l'auteur s'ajoute à la RLS, qui laisse l'équipe tout lire.
 */
export async function getOwnPlantation(userId: string, id: string): Promise<OwnPlantation> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("plantations")
    .select(ownColumns)
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw fromDatabase(error);
  if (!data) throw new AppError("NOT_FOUND");

  const [plantation] = await withSignedPhotos(supabase, [data]);
  return plantation!;
}
