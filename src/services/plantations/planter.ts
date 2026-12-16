import "server-only";

import { AppError } from "@/lib/security/errors";
import { createServerSupabase } from "@/lib/supabase/server";

/** Ce que le formulaire « Planter un arbre » montre de la personne connectée. */
export type Planter = {
  /** Prénom et nom, ou chaîne vide si le profil n'en porte pas. */
  name: string;
  countryCode: string | null;
};

export async function getPlanter(userId: string): Promise<Planter> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("profiles")
    .select("first_name, last_name, country_code")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new AppError("SERVICE_UNAVAILABLE", { message: "lecture du profil impossible", cause: error });

  return {
    name: [data?.first_name, data?.last_name].filter(Boolean).join(" "),
    countryCode: data?.country_code ?? null,
  };
}
