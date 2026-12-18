import "server-only";

import { getServerEnv } from "@/lib/env.server";

import type { EmailProvider } from "./provider";
import { createResendProvider } from "./resend";

export type { Email, EmailProvider } from "./provider";

/** Le service d'envoi configuré, ou `null` tant que sa clé et l'adresse d'expédition manquent. */
export function getEmailProvider(): EmailProvider | null {
  const { EMAIL_API_KEY: apiKey, EMAIL_FROM: from } = getServerEnv();
  return apiKey && from ? createResendProvider({ apiKey, from }) : null;
}
