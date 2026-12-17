import "server-only";

import { plantationLimits } from "@/constants/limits";
import { createServerSupabase } from "@/lib/supabase/server";
import type { ListPlantationsQuery } from "@/lib/validations/plantation";

import { afterCursor, decodeCursor, encodeCursor } from "./cursor";
import { fromDatabase } from "./errors";
import { ownColumns, withSignedPhotos, type OwnPlantation } from "./view";

export type OwnPlantationPage = {
  items: OwnPlantation[];
  /** À renvoyer dans `cursor` pour la page suivante ; `null` sur la dernière. */
  next_cursor: string | null;
};

/** Les déclarations de cette personne, des plus récentes aux plus anciennes. */
export async function listOwnPlantations(
  userId: string,
  query: ListPlantationsQuery,
  pageSize: number = plantationLimits.pageSize,
): Promise<OwnPlantationPage> {
  const cursor = query.cursor === undefined ? null : decodeCursor(query.cursor);
  const supabase = await createServerSupabase();

  let request = supabase
    .from("plantations")
    .select(ownColumns)
    .eq("user_id", userId)
    .order("declared_at", { ascending: false })
    .order("id", { ascending: false })
    // Une ligne de plus que la page dit s'il y a une suite, sans compter.
    .limit(pageSize + 1);
  if (query.status) request = request.eq("status", query.status);
  if (cursor) request = request.or(afterCursor("declared_at", cursor, false));

  const { data, error } = await request;
  if (error) throw fromDatabase(error);

  const page = data.slice(0, pageSize);
  const last = page.at(-1);
  return {
    items: await withSignedPhotos(supabase, page),
    next_cursor: data.length > page.length && last ? encodeCursor([last.declared_at, last.id]) : null,
  };
}
