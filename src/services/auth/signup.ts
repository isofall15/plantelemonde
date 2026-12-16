import "server-only";

import { newProof, proofDigest } from "@/lib/auth/signup-proof";
import { detectCountry } from "@/lib/geolocation/country";
import { AppError } from "@/lib/security/errors";
import { atLeast } from "@/lib/utils/timing";
import type { SignUpRequest } from "@/lib/validations/auth";

import { discardPendingSignup, findPendingSignup } from "./accounts";
import { authFailure, privilegedAuth } from "./clients";
import { assertHuman, enforceEmailLimit } from "./limits";

/** Durée minimale de la réponse : une adresse déjà prise ne doit pas répondre plus vite. */
export const SIGN_UP_MIN_MS = 700;

// L'adresse a déjà un compte : la réponse est celle d'une inscription réussie.
const alreadyTaken = new Set<string>(["user_already_exists", "email_exists"]);

/**
 * Crée le compte et fait partir le code de confirmation. Rend la preuve à déposer dans le
 * navigateur, que l'adresse ait été nouvelle, en attente ou déjà prise.
 */
export async function registerAccount(input: SignUpRequest, headers: Headers): Promise<{ proof: string }> {
  // Turnstile d'abord : un robot ne doit pas pouvoir épuiser le compteur de l'adresse d'un autre.
  await assertHuman(input.captchaToken, headers);
  await enforceEmailLimit("signUp", input.email);

  return atLeast(SIGN_UP_MIN_MS, async () => {
    const proof = newProof();
    const country = detectCountry(headers);

    // Une inscription jamais confirmée est remplacée : Supabase Auth garderait son mot de passe.
    const pending = await findPendingSignup(input.email);
    if (pending) await discardPendingSignup(pending);

    const { error } = await privilegedAuth().signUp({
      email: input.email,
      password: input.password,
      options: {
        data: {
          first_name: input.firstName,
          last_name: input.lastName,
          ...(country ? { country_code: country } : {}),
          signup_proof: proofDigest(proof),
        },
      },
    });

    if (!error || (error.code && alreadyTaken.has(error.code))) return { proof };
    if (error.code === "weak_password") throw new AppError("VALIDATION_FAILED", { fields: ["password"] });
    if (error.code === "email_address_invalid") throw new AppError("VALIDATION_FAILED", { fields: ["email"] });
    throw authFailure(error);
  });
}
