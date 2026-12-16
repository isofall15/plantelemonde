import "server-only";

import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import { createAdminSupabase } from "@/lib/supabase/admin";

import { authFailure } from "./clients";

/**
 * À appeler avant de poser la moindre session dans le navigateur. Un compte qui n'est pas actif
 * perd les sessions qui viennent de lui être ouvertes, et lève `ACCOUNT_SUSPENDED`.
 */
export async function assertActive(userId: string, accessToken: string): Promise<void> {
  const admin = createAdminSupabase();
  const { data, error } = await admin.from("profiles").select("status").eq("id", userId).maybeSingle();
  if (error) throw new AppError("SERVICE_UNAVAILABLE", { message: "Lecture du profil impossible", cause: error });
  if (data?.status === "active") return;

  const { error: revokeError } = await admin.auth.admin.signOut(accessToken, "global");
  if (revokeError) logger.warn("auth.suspended_revoke_failed", { userId, error: revokeError });
  throw new AppError("ACCOUNT_SUSPENDED");
}

/** Identifiant de l'inscription jamais confirmée de cette adresse, ou `null`. */
export async function findPendingSignup(email: string): Promise<string | null> {
  const { data, error } = await createAdminSupabase().rpc("pending_signup_id", { p_email: email });
  if (error) throw new AppError("SERVICE_UNAVAILABLE", { message: "pending_signup_id indisponible", cause: error });
  return data || null;
}

/** Supprime une inscription jamais confirmée, avec son profil. */
export async function discardPendingSignup(userId: string): Promise<void> {
  const { error } = await createAdminSupabase().auth.admin.deleteUser(userId);
  if (error && error.status !== 404) throw authFailure(error);
}

/** Rattache une inscription en attente à une nouvelle preuve. Les autres métadonnées restent. */
export async function attachProof(userId: string, digest: string): Promise<void> {
  const { error } = await createAdminSupabase().auth.admin.updateUserById(userId, {
    user_metadata: { signup_proof: digest },
  });
  if (error) throw authFailure(error);
}
