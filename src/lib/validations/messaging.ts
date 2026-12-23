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

export const startConversationSchema = z.strictObject({ recipient_id: z.uuid() });

export const messagesQuerySchema = z.object({ before: z.string().min(1).max(300).optional() });

export const sendMessageSchema = z.strictObject({ client_id: z.uuid(), content: messageText });

export type SendMessageBody = z.output<typeof sendMessageSchema>;

export const conversationActionSchema = z.strictObject({ action: z.enum(conversationActions) });

export const blockSchema = z.strictObject({ user_id: z.uuid(), blocked: z.boolean() });

export type BlockBody = z.output<typeof blockSchema>;

/** Les pages de la messagerie : un curseur ou un choix illisible est ignoré. */
export const messagingPageSchema = z.object({
  suite: z.string().max(300).optional().catch(undefined),
  archives: z.literal("1").optional().catch(undefined),
});
