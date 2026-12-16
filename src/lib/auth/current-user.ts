import "server-only";

import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { cache } from "react";

import { AppError } from "@/lib/security/errors";
import type { AppRole } from "@/lib/security/route-policy";
import { createServerSupabase } from "@/lib/supabase/server";
import type { Database } from "@/types/supabase";

export type CurrentUser = {
  id: string;
  email: string | null;
  status: Database["public"]["Enums"]["profile_status"];
  roles: readonly AppRole[];
};

/**
 * La personne qui fait la requête, ou `null` pour un visiteur. L'identité est vérifiée auprès de
 * Supabase Auth (`getUser`), puis le statut et les rôles sont lus en base : ni le jeton ni ses
 * métadonnées ne font foi.
 *
 * Une panne n'est pas une déconnexion : elle lève `SERVICE_UNAVAILABLE` au lieu de rendre `null`.
 * `cache` partage le résultat entre le layout et la page d'une même requête.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createServerSupabase();

  const { data, error } = await supabase.auth.getUser();
  if (error) {
    if (isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500) {
      throw new AppError("SERVICE_UNAVAILABLE", { message: "Supabase Auth indisponible", cause: error });
    }
    return null;
  }

  const id = data.user.id;
  const [profile, roles] = await Promise.all([
    supabase.from("profiles").select("status").eq("id", id).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", id).limit(20),
  ]);
  if (profile.error || roles.error) {
    throw new AppError("SERVICE_UNAVAILABLE", {
      message: "Lecture du profil ou des rôles impossible",
      cause: profile.error ?? roles.error,
    });
  }
  // Un compte sans profil (en cours de suppression) n'est personne.
  if (!profile.data) return null;

  return {
    id,
    email: data.user.email ?? null,
    status: profile.data.status,
    roles: roles.data.map((row) => row.role),
  };
});
