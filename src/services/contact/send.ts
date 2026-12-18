import "server-only";

// Un message du formulaire de contact : contrôles contre le spam, enregistrement, puis
// notification de l'équipe. Aucune donnée saisie n'est écrite dans les journaux.

import { CONTACT } from "@/constants/site";
import { getEmailProvider, type EmailProvider } from "@/lib/email";
import { getServerEnv } from "@/lib/env.server";
import { AppError } from "@/lib/security/errors";
import { clientIpHash, hashIdentifier } from "@/lib/security/ip";
import { logger } from "@/lib/security/logger";
import { createAdminSupabase } from "@/lib/supabase/admin";
import type { ContactRequest } from "@/lib/validations/contact";
import { assertHuman } from "@/services/auth/limits";
import { consumeRateLimit, type RateLimitRule } from "@/services/security/rate-limit-store";

/** Messages acceptés d'une même adresse e-mail. La limite par adresse IP est dans route-policy.ts. */
export const contactEmailLimit: RateLimitRule = { max: 3, windowSeconds: 3600 };

export async function sendContactMessage(
  input: ContactRequest,
  headers: Headers,
  provider: EmailProvider | null = getEmailProvider(),
): Promise<void> {
  // Champ piège rempli : un robot. Il reçoit la même réponse qu'une personne, et rien n'est gardé.
  if (input.homepage) {
    logger.info("contact.honeypot");
    return;
  }

  await assertHuman(input.captchaToken, headers);

  const verdict = await consumeRateLimit(
    `contact.send|email:${hashIdentifier(`email:${input.email}`)}`,
    contactEmailLimit,
  );
  if (!verdict.allowed) throw new AppError("RATE_LIMITED", { retryAfterSeconds: verdict.retryAfterSeconds });

  const { error } = await createAdminSupabase()
    .from("contact_messages")
    .insert({
      full_name: input.fullName,
      email: input.email,
      subject: input.subject,
      message: input.message,
      ip_hash: clientIpHash(headers),
    });
  if (error) throw new AppError("INTERNAL", { cause: error });

  await notifyTeam(input, provider);
}

/**
 * Prévient l'équipe. Le message est déjà enregistré : un service d'e-mail absent ou en panne ne
 * doit pas faire croire à la personne que son envoi a échoué.
 */
async function notifyTeam(input: ContactRequest, provider: EmailProvider | null): Promise<void> {
  if (!provider) {
    logger.warn("contact.email_not_configured");
    return;
  }
  try {
    await provider.send({
      to: getServerEnv().CONTACT_NOTIFICATION_TO ?? CONTACT.email,
      subject: `[Contact] ${input.subject}`,
      text: `${input.fullName} <${input.email}>\n\n${input.message}`,
      replyTo: input.email,
    });
  } catch (error) {
    logger.error("contact.notify_failed", { error });
  }
}
