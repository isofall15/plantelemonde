import "server-only";

import { isAuthRetryableFetchError, type AuthError, type Session } from "@supabase/supabase-js";

import { AppError } from "@/lib/security/errors";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createPublicSupabase } from "@/lib/supabase/public";

/**
 * Supabase Auth avec la clé Service Role, à laquelle il ne demande pas de captcha : c'est à
 * l'appelant d'avoir vérifié Turnstile quand il le faut (docs/DECISIONS.md, D-035).
 *
 * Un client par opération : après une connexion, il garde la session en mémoire.
 */
export function privilegedAuth() {
  return createAdminSupabase().auth;
}

/** Supabase Auth avec la clé anonyme et sans cookie : vérifier un code, puis agir avec sa session. */
export function anonymousAuth() {
  return createPublicSupabase().auth;
}

export type Tokens = Pick<Session, "access_token" | "refresh_token">;

export function tokensOf({ access_token, refresh_token }: Session): Tokens {
  return { access_token, refresh_token };
}

export function isUnreachable(error: AuthError): boolean {
  return isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500;
}

/** Erreur de Supabase Auth qu'aucun cas prévu n'explique, en erreur de l'application. */
export function authFailure(error: AuthError): AppError {
  if (error.code === "over_request_rate_limit" || error.code === "over_email_send_rate_limit") {
    return new AppError("RATE_LIMITED", { retryAfterSeconds: 300, cause: error });
  }
  if (isUnreachable(error)) {
    return new AppError("SERVICE_UNAVAILABLE", { message: "Supabase Auth indisponible", cause: error });
  }
  return new AppError("INTERNAL", { message: "réponse inattendue de Supabase Auth", cause: error });
}

/** Un code faux, expiré ou déjà utilisé : Supabase Auth ne les distingue pas, nous non plus. */
export function isRefusedCode(error: AuthError): boolean {
  return error.code === "otp_expired" || error.code === "validation_failed";
}
