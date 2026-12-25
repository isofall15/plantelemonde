// L'envoi d'un message déjà chiffré au serveur. Rien n'est lancé : chaque issue dit quoi faire du
// message.

import { socialRequest, type SocialFailure } from "@/lib/social/client";

import type { Message, MessagingRefusal } from "./types";

export type SendOutcome =
  | { status: "sent"; message: Message }
  /** Réseau coupé ou site en panne : le message peut attendre sur l'appareil. */
  | { status: "offline" }
  /** Trop d'envois. `daily` : le plafond du jour est atteint. */
  | { status: "slow"; retryAfterSeconds: number; daily: boolean }
  /** Session fermée, ou autre compte : il faut se reconnecter. */
  | { status: "login" }
  /** La clé d'une des deux personnes a changé depuis la dernière lecture : à relire. */
  | { status: "stale" }
  /** Cet appareil n'a pas la clé de la personne : il faut son code de secours. */
  | { status: "locked" }
  | { status: "refused"; reason: MessagingRefusal };

/** Ce que le serveur reçoit : jamais le texte en clair. */
export type SealedBody = {
  client_id: string;
  content: string;
  salt: string;
  iv: string;
  sender_key: string;
  recipient_key: string;
};

export async function postMessage(
  conversationId: string,
  body: SealedBody,
  fetcher?: typeof fetch,
): Promise<SendOutcome> {
  const result = await socialRequest<Message>(`/api/conversations/${conversationId}/messages`, {
    method: "POST",
    body,
    ...(fetcher ? { fetcher } : {}),
  });
  return result.ok ? { status: "sent", message: result.data } : failureOutcome(result);
}

/** Ce qu'un échec du serveur ou du réseau veut dire pour le message. */
export function failureOutcome(result: SocialFailure): SendOutcome {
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
    case "CONFLICT":
      if (result.fields?.includes("messaging.keys")) return { status: "stale" };
      return { status: "refused", reason: "other" };
    default:
      return { status: "refused", reason: refusalOf(result.code, result.fields) };
  }
}

/** La raison d'un refus, telle que l'écran sait la dire. */
export function refusalOf(code: string, fields: readonly string[] = []): MessagingRefusal {
  if (fields.includes("messaging.muted")) return "muted";
  if (fields.includes("messaging.blocked")) return "blocked";
  // Le vendeur qui écrit sous son propre produit.
  if (fields.includes("messaging.self")) return "self";
  if (code === "FEATURE_CLOSED") return "closed";
  if (code === "NOT_FOUND") return "gone";
  return "other";
}
