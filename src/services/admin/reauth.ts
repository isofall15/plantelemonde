import "server-only";

// « Authentification récente » : avant une action sensible, la personne redonne son mot de passe.
// La confirmation vaut dix minutes, pour cette session seulement : un autre appareil, ou la même
// personne reconnectée, la redonne.

import { adminLimits } from "@/constants/limits";
import type { CurrentUser } from "@/lib/auth/current-user";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { authFailure, privilegedAuth } from "@/services/auth/clients";
import { enforceEmailLimit } from "@/services/auth/limits";
import { fromDatabase } from "@/services/plantations/errors";

/** L'identifiant de la session, lu dans un jeton que Supabase Auth vient de vérifier. */
async function currentSessionId(): Promise<string> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.auth.getClaims();
  const session = data?.claims.session_id;
  if (error || typeof session !== "string") throw new AppError("UNAUTHENTICATED", { cause: error });
  return session;
}

export async function confirmIdentity(user: CurrentUser, password: string, headers: Headers): Promise<void> {
  if (!user.email) throw new AppError("FORBIDDEN", { message: "compte sans adresse e-mail" });
  await enforceEmailLimit("confirmIdentity", user.email);
  const session = await currentSessionId();

  // Un client à part : la session ouverte pour vérifier le mot de passe est aussitôt refermée.
  const auth = privilegedAuth();
  const { data, error } = await auth.signInWithPassword({ email: user.email, password });
  if (error) {
    throw error.code === "invalid_credentials"
      ? new AppError("INVALID_CREDENTIALS", { fields: ["password"] })
      : authFailure(error);
  }
  const { error: closeError } = await auth.signOut({ scope: "local" });
  if (closeError) logger.error("admin.confirmation_session_not_closed", { error: closeError });
  if (data.user.id !== user.id) throw new AppError("FORBIDDEN", { message: "session d'un autre compte" });

  const { error: writeError } = await createAdminSupabase()
    .from("admin_confirmations")
    .upsert({ user_id: user.id, session_id: session, confirmed_at: new Date().toISOString() });
  if (writeError) throw fromDatabase(writeError);

  await recordAudit({ action: "admin.confirm_identity", entity: "user", entityId: user.id, actorId: user.id, headers });
}

/** Lève `REAUTH_REQUIRED` si le mot de passe n'a pas été confirmé depuis peu dans cette session. */
export async function assertRecentAuth(user: CurrentUser): Promise<void> {
  const session = await currentSessionId();
  const since = new Date(Date.now() - adminLimits.confirmationSeconds * 1000).toISOString();
  const { data, error } = await createAdminSupabase()
    .from("admin_confirmations")
    .select("confirmed_at")
    .eq("user_id", user.id)
    .eq("session_id", session)
    .gt("confirmed_at", since)
    .limit(1);
  if (error) throw fromDatabase(error);
  if (data.length === 0) throw new AppError("REAUTH_REQUIRED");
}
