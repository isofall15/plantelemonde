import "server-only";

import { AppError } from "@/lib/security/errors";
import type { createServerSupabase } from "@/lib/supabase/server";

import { fromDatabase } from "./errors";

type Client = Awaited<ReturnType<typeof createServerSupabase>>;

type TreeChoice = { tree_type_id?: number; other_tree_label?: string };

/**
 * Le type d'arbre à enregistrer : celui qui est demandé s'il est proposé, ou « Autre » quand
 * seul un libellé est donné.
 */
export async function resolveTreeType(
  supabase: Client,
  choice: TreeChoice,
): Promise<{ tree_type_id: number; other_tree_label?: string; isOther: boolean }> {
  const offered = supabase.from("tree_types").select("id, is_other").eq("is_active", true);
  const { data, error } = await (
    choice.tree_type_id === undefined ? offered.eq("is_other", true) : offered.eq("id", choice.tree_type_id)
  ).maybeSingle();

  if (error) throw fromDatabase(error);
  if (!data) throw new AppError("VALIDATION_FAILED", { fields: ["body.tree_type_id"] });

  return {
    tree_type_id: data.id,
    isOther: data.is_other,
    ...(choice.other_tree_label === undefined ? {} : { other_tree_label: choice.other_tree_label }),
  };
}

export async function assertKnownCountry(supabase: Client, code: string): Promise<void> {
  const { data, error } = await supabase.from("countries").select("code").eq("code", code).maybeSingle();
  if (error) throw fromDatabase(error);
  if (!data) throw new AppError("VALIDATION_FAILED", { fields: ["body.country_code"] });
}
