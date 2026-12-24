// Schémas de la messagerie, partagés par le navigateur et le serveur. Le serveur revalide toujours.
//
// Le message d'une erreur est une clé de traduction, sous `messaging.validation`.

import { z } from "zod";

import { conversationActions, messagingLimits } from "@/constants/messaging";
import { sanitizeText } from "@/lib/security/sanitize";

export type MessageValidationKey = "required" | "tooLong";

export const messageText = z.string("required").transform((value, context) => {
  const clean = sanitizeText(value, { multiline: true });
  // En caractères, comme `char_length` en base : un emoji vaut un.
  const length = [...clean].length;
  if (length === 0) context.addIssue({ code: "custom", message: "required" });
  else if (length > messagingLimits.messageMax) context.addIssue({ code: "custom", message: "tooLong" });
  return clean;
});

export const conversationParamsSchema = z.object({ id: z.uuid() });

export const conversationsQuerySchema = z.object({
  archived: z.enum(["0", "1"]).optional(),
  cursor: z.string().min(1).max(300).optional(),
});

/**
 * À qui écrire : une personne, ou le vendeur d'un produit ou d'une boutique, que le serveur retrouve
 * lui-même : une page publique ne donne pas l'identifiant de son compte.
 */
export const startConversationSchema = z.union([
  z.strictObject({ recipient_id: z.uuid() }),
  z.strictObject({ product_id: z.uuid() }),
  z.strictObject({ shop_id: z.uuid() }),
]);

export type StartConversationBody = z.output<typeof startConversationSchema>;

export const messagesQuerySchema = z.object({ before: z.string().min(1).max(300).optional() });

const base64 = (min: number, max = min) =>
  z.string().min(min).max(max).regex(/^[A-Za-z0-9+/]+={0,2}$/);

/**
 * Un message arrive chiffré : le serveur ne reçoit jamais son texte, et refuse un envoi en clair.
 * La longueur en caractères est tenue par l'appareil (`messageText`), la taille chiffrée ici.
 */
export const sendMessageSchema = z.strictObject({
  client_id: z.uuid(),
  content: base64(24, 5400),
  salt: base64(24),
  iv: base64(16),
  sender_key: z.uuid(),
  recipient_key: z.uuid(),
});

export type SendMessageBody = z.output<typeof sendMessageSchema>;

export const messagingKeySchema = z.strictObject({
  key_id: z.uuid(),
  public_key: base64(88),
  wrapped_key: base64(100, 400),
  salt: base64(24),
  iv: base64(16),
  iterations: z.number().int().min(600_000).max(2_000_000),
  replace: z.boolean(),
});

export type MessagingKeyBody = z.output<typeof messagingKeySchema>;

export const confirmKeySchema = z.strictObject({ key_id: z.uuid() });

export const conversationActionSchema = z.strictObject({ action: z.enum(conversationActions) });

export const blockSchema = z.strictObject({ user_id: z.uuid(), blocked: z.boolean() });

export type BlockBody = z.output<typeof blockSchema>;

/** Les pages de la messagerie : un curseur ou un choix illisible est ignoré. */
export const messagingPageSchema = z.object({
  suite: z.string().max(300).optional().catch(undefined),
  archives: z.literal("1").optional().catch(undefined),
});
