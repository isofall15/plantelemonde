import "server-only";

import { createAdminSupabase } from "@/lib/supabase/admin";

import { fromDatabase } from "./errors";
import { getOwnPlantation } from "./get";
import type { OwnPlantation } from "./view";

/**
 * Renvoie en modération, telle quelle, une déclaration refusée ou à corriger. Passe par la clé
 * Service Role : la RLS n'ouvre pas au navigateur une déclaration refusée. La fonction appelée
 * vérifie l'auteur, l'état de son compte et celui de la déclaration.
 */
export async function resubmitPlantation(userId: string, id: string): Promise<OwnPlantation> {
  const { error } = await createAdminSupabase().rpc("revise_plantation", {
    p_id: id,
    p_user_id: userId,
    p_resubmit: true,
  });
  if (error) throw fromDatabase(error);

  return getOwnPlantation(userId, id);
}
