import "server-only";

import { randomBytes } from "node:crypto";

import { proofMatches } from "@/lib/auth/signup-proof";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import { createAdminSupabase } from "@/lib/supabase/admin";

import { assertActive } from "./accounts";
import { anonymousAuth, authFailure, isRefusedCode, privilegedAuth, tokensOf, type Tokens } from "./clients";
import { enforceEmailLimit } from "./limits";

export type Confirmation =
  | { status: "signed_in"; tokens: Tokens }
  /** L'adresse est confirmée, mais le mot de passe du compte n'est pas sûr : il faut le choisir. */
  | { status: "choose_password" };

export async function confirmSignup(
  input: { email: string; code: string },
  proof: string | undefined,
  headers: Headers,
): Promise<Confirmation> {
  await enforceEmailLimit("verifyCode", input.email);

  const auth = anonymousAuth();
  const { data, error } = await auth.verifyOtp({ type: "signup", email: input.email, token: input.code });
  if (error) throw isRefusedCode(error) ? new AppError("INVALID_CODE") : authFailure(error);

  const { session, user } = data;
  if (!session || !user) throw new AppError("INTERNAL", { message: "code accepté sans session" });

  const digest: unknown = user.user_metadata.signup_proof;
  if (typeof digest === "string" && !proofMatches(proof, digest)) {
    // Ce navigateur n'a pas montré qu'il connaît le mot de passe : quelqu'un d'autre a pu le poser.
    const { error: resetError } = await createAdminSupabase().auth.admin.updateUserById(user.id, {
      password: `a1${randomBytes(32).toString("base64url")}`,
    });
    const { error: revokeError } = await auth.signOut({ scope: "global" });
    if (revokeError) logger.error("auth.revoke_failed", { userId: user.id, error: revokeError });
    if (resetError) throw authFailure(resetError);

    await recordAudit({ action: "auth.signup.password_discarded", entity: "user", entityId: user.id, actorId: user.id, headers });
    return { status: "choose_password" };
  }

  await assertActive(user.id, session.access_token);
  await recordAudit({ action: "auth.signup.confirmed", entity: "user", entityId: user.id, actorId: user.id, headers });
  return { status: "signed_in", tokens: tokensOf(session) };
}

/** Renvoie le code d'inscription. La réponse est la même que l'adresse soit connue ou non. */
export async function resendSignupCode(email: string): Promise<void> {
  await enforceEmailLimit("resendCode", email);

  const { error } = await privilegedAuth().resend({ type: "signup", email });
  if (!error) return;
  // Sans réponse du tout, rien ne part pour personne : on peut le dire.
  if ((error.status ?? 0) === 0) throw authFailure(error);
  logger.warn("auth.resend_failed", { code: error.code, status: error.status });
}
