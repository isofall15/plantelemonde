// L'envoi d'un message au serveur, depuis une conversation ouverte ou depuis la file hors ligne.
// Rien n'est lancé : chaque issue dit quoi faire du message.

import { socialRequest } from "@/lib/social/client";

import type { Message, MessagingRefusal } from "./types";

export type SendOutcome =
  | { status: "sent"; message: Message }
  /** Réseau coupé ou site en panne : le message peut attendre sur l'appareil. */
  | { status: "offline" }
  /** Trop d'envois. `daily` : le plafond du jour est atteint. */
  | { status: "slow"; retryAfterSeconds: number; daily: boolean }
  /** Session fermée, ou autre compte : il faut se reconnecter. */
  | { status: "login" }
  | { status: "refused"; reason: MessagingRefusal };

export async function postMessage(
  conversationId: string,
  body: { client_id: string; content: string },
  fetcher?: typeof fetch,
): Promise<SendOutcome> {
  const result = await socialRequest<Message>(`/api/conversations/${conversationId}/messages`, {
    method: "POST",
    body,
    ...(fetcher ? { fetcher } : {}),
  });
  if (result.ok) return { status: "sent", message: result.data };

  switch (result.code) {
    case "network":
    case "INTERNAL":
    case "SERVICE_UNAVAILABLE":
      return { status: "offline" };
    case "RATE_LIMITED":
      return {
        status: "slow",
        retryAfterSeconds: result.retryAfterSeconds ?? 60,
        daily: result.fields?.includes("messaging.daily") ?? false,
      };
    case "UNAUTHENTICATED":
    case "ACCOUNT_MISMATCH":
      return { status: "login" };
    default:
      return { status: "refused", reason: refusalOf(result.code, result.fields) };
  }
}

/** La raison d'un refus, telle que l'écran sait la dire. */
export function refusalOf(code: string, fields: readonly string[] = []): MessagingRefusal {
  if (fields.includes("messaging.muted")) return "muted";
  if (fields.includes("messaging.blocked")) return "blocked";
  if (fields.includes("body.content.repeated")) return "repeated";
  if (code === "NOT_FOUND") return "gone";
  return "other";
}
