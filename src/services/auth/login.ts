import "server-only";

import { newProof, proofDigest } from "@/lib/auth/signup-proof";
import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import { atLeast } from "@/lib/utils/timing";
import type { LogInRequest } from "@/lib/validations/auth";

import { assertActive, attachProof, findPendingSignup } from "./accounts";
import { authFailure, privilegedAuth, tokensOf, type Tokens } from "./clients";
import { assertHuman, enforceEmailLimit, isCaptchaDue } from "./limits";

/** Durée minimale de la réponse : une adresse inconnue ne doit pas répondre plus vite. */
export const LOG_IN_MIN_MS = 500;

export type LogInResult =
  | { status: "signed_in"; tokens: Tokens }
  /** Bon mot de passe, adresse jamais confirmée : un code vient de partir. */
  | { status: "unconfirmed"; proof: string };

export async function logIn(input: LogInRequest, headers: Headers): Promise<LogInResult> {
  await enforceEmailLimit("logIn", input.email);
  if (await isCaptchaDue(input.email, headers)) await assertHuman(input.captchaToken, headers);

  return atLeast(LOG_IN_MIN_MS, async () => {
    const auth = privilegedAuth();
    const { data, error } = await auth.signInWithPassword({ email: input.email, password: input.password });

    if (!error) {
      await assertActive(data.user.id, data.session.access_token);
      return { status: "signed_in", tokens: tokensOf(data.session) };
    }

    switch (error.code) {
      case "invalid_credentials":
        throw new AppError("INVALID_CREDENTIALS");
      case "user_banned":
        throw new AppError("ACCOUNT_SUSPENDED");
      // Supabase Auth ne le dit qu'après avoir reconnu le mot de passe.
      case "email_not_confirmed":
        return { status: "unconfirmed", proof: await resumeSignup(input.email) };
      default:
        throw authFailure(error);
    }
  });
}

async function resumeSignup(email: string): Promise<string> {
  const proof = newProof();
  const pending = await findPendingSignup(email);
  if (pending) await attachProof(pending, proofDigest(proof));

  const { error } = await privilegedAuth().resend({ type: "signup", email });
  // Un code vient peut-être déjà de partir : la personne le saisira, ou en redemandera un.
  if (error && error.code !== "over_email_send_rate_limit") throw authFailure(error);
  if (error) logger.info("auth.resend_throttled");
  return proof;
}
