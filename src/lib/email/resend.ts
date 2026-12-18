import "server-only";

import { AppError } from "@/lib/security/errors";

import type { Email, EmailProvider } from "./provider";

const ENDPOINT = "https://api.resend.com/emails";
const TIMEOUT_MS = 5000;

/** Resend, appelé par son API : une requête ne justifie pas sa bibliothèque. */
export function createResendProvider({ apiKey, from }: { apiKey: string; from: string }): EmailProvider {
  return {
    async send({ to, subject, text, replyTo }: Email) {
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({ from, to: [to], subject, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
      // Le corps de la réponse peut citer des adresses : seul le statut est retenu.
      if (!response.ok) {
        throw new AppError("SERVICE_UNAVAILABLE", { message: `Resend a répondu ${response.status}` });
      }
    },
  };
}
