import "server-only";

import type { CurrentUser } from "@/lib/auth/current-user";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import { atLeast } from "@/lib/utils/timing";
import type {
  ChangePasswordRequest,
  RequestPasswordResetRequest,
  ResetPasswordRequest,
} from "@/lib/validations/auth";

import { assertActive } from "./accounts";
import { anonymousAuth, authFailure, isRefusedCode, privilegedAuth, tokensOf, type Tokens } from "./clients";
import { assertHuman, enforceEmailLimit } from "./limits";

/** Durée minimale de la réponse : envoyer un e-mail ou ne rien faire ne doit pas se distinguer. */
export const RESET_REQUEST_MIN_MS = 700;

/** Fait partir un code de récupération si l'adresse a un compte. Ne dit jamais si c'est le cas. */
export async function requestPasswordReset(input: RequestPasswordResetRequest, headers: Headers): Promise<void> {
  await assertHuman(input.captchaToken, headers);
  await enforceEmailLimit("requestPasswordReset", input.email);

  await atLeast(RESET_REQUEST_MIN_MS, async () => {
    const { error } = await privilegedAuth().resetPasswordForEmail(input.email);
    if (!error) return;
    // Sans réponse du tout, rien ne part pour personne : on peut le dire. Toute autre erreur
    // pourrait ne survenir que pour une adresse qui a un compte.
    if ((error.status ?? 0) === 0) throw authFailure(error);
    logger.warn("auth.recover_failed", { code: error.code, status: error.status });
  });
}

/**
 * Change le mot de passe de la personne qui présente le code reçu par e-mail, puis ferme toutes
 * ses sessions : elle se reconnecte avec le nouveau.
 */
export async function resetPassword(input: ResetPasswordRequest, headers: Headers): Promise<void> {
  await enforceEmailLimit("resetPassword", input.email);

  const auth = anonymousAuth();
  const { data, error } = await auth.verifyOtp({ type: "recovery", email: input.email, token: input.code });
  if (error) throw isRefusedCode(error) ? new AppError("INVALID_CODE") : authFailure(error);
  const { user } = data;
  if (!user || !data.session) throw new AppError("INTERNAL", { message: "code accepté sans session" });

  const { error: updateError } = await auth.updateUser({ password: input.password });
  // `same_password` : c'est déjà le mot de passe demandé, le but est atteint.
  if (updateError && updateError.code !== "same_password") {
    await auth.signOut({ scope: "local" });
    if (updateError.code === "weak_password") throw new AppError("VALIDATION_FAILED", { fields: ["password"] });
    throw authFailure(updateError);
  }

  const { error: revokeError } = await auth.signOut({ scope: "global" });
  if (revokeError) logger.error("auth.revoke_failed", { userId: user.id, error: revokeError });

  await recordAudit({ action: "auth.password.reset", entity: "user", entityId: user.id, actorId: user.id, headers });
}

/**
 * Change le mot de passe d'une personne connectée, qui donne son mot de passe actuel. Ferme ses
 * autres sessions et rend les jetons de celle qui reste.
 */
export async function changePassword(
  user: CurrentUser,
  input: ChangePasswordRequest,
  headers: Headers,
): Promise<Tokens> {
  if (!user.email) throw new AppError("FORBIDDEN", { message: "compte sans adresse e-mail" });
  await enforceEmailLimit("changePassword", user.email);

  // Une session neuve : elle prouve le mot de passe actuel, et Supabase Auth l'exige récente.
  const auth = privilegedAuth();
  const { data, error } = await auth.signInWithPassword({ email: user.email, password: input.currentPassword });
  if (error) {
    throw error.code === "invalid_credentials"
      ? new AppError("INVALID_CREDENTIALS", { fields: ["currentPassword"] })
      : authFailure(error);
  }
  if (data.user.id !== user.id) throw new AppError("FORBIDDEN", { message: "session d'un autre compte" });
  await assertActive(user.id, data.session.access_token);

  const { error: updateError } = await auth.updateUser({ password: input.password });
  if (updateError && updateError.code !== "same_password") {
    await auth.signOut({ scope: "local" });
    if (updateError.code === "weak_password") throw new AppError("VALIDATION_FAILED", { fields: ["password"] });
    throw authFailure(updateError);
  }

  const { error: revokeError } = await auth.signOut({ scope: "others" });
  if (revokeError) logger.error("auth.revoke_failed", { userId: user.id, error: revokeError });

  await recordAudit({ action: "auth.password.change", entity: "user", entityId: user.id, actorId: user.id, headers });
  return tokensOf(data.session);
}
