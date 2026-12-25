import "server-only";

import { messagingLimits } from "@/constants/messaging";
import type { CurrentUser } from "@/lib/auth/current-user";
import { CIPHER_VERSION } from "@/lib/messaging/crypto";
import type { Message, MessagePage, Thread } from "@/lib/messaging/types";
import { AppError } from "@/lib/security/errors";
import { decodeSocialCursor, encodeSocialCursor } from "@/lib/social/cursor";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import type { SendMessageBody } from "@/lib/validations/messaging";
import { afterCursor } from "@/services/plantations/cursor";

import { viewConversation } from "./conversations";
import { assertMessagingEnabled, fromMessagingDatabase } from "./errors";
import { SEALED_COLUMNS, sealedOf } from "./sealed";
import { assertOpen } from "@/services/settings/read";

/**
 * Une page de messages, lue avec la session de la personne : la base ne lui ouvre que les siennes,
 * et rien de ce qu'elle a supprimé de son côté.
 */
async function readMessages(user: CurrentUser, conversationId: string, before?: string): Promise<MessagePage> {
  const cursor = before === undefined ? null : decodeSocialCursor(before);
  if (before !== undefined && !cursor) throw new AppError("VALIDATION_FAILED", { fields: ["query.before"] });

  const size = messagingLimits.messagesPageSize;
  const supabase = await createServerSupabase();
  let query = supabase
    .from("messages")
    .select(`id, client_id, author_id, content, created_at, ${SEALED_COLUMNS}`)
    .eq("conversation_id", conversationId);
  if (cursor) query = query.or(afterCursor("created_at", cursor, false));
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    // Une ligne de plus que la page : elle dit s'il y en a d'autres.
    .limit(size + 1);
  if (error) throw fromMessagingDatabase(error);

  const page = data.slice(0, size);
  const oldest = page.at(-1);
  return {
    messages: page.reverse().map((row) => ({
      id: row.id,
      clientId: row.client_id,
      mine: row.author_id === user.id,
      content: row.content,
      createdAt: row.created_at,
      sealed: sealedOf(row),
    })),
    olderCursor: data.length > size && oldest ? encodeSocialCursor([oldest.created_at, oldest.id]) : null,
  };
}

/** La conversation et ses derniers messages, ou ceux d'avant `before`. */
export async function readThread(user: CurrentUser, conversationId: string, before?: string): Promise<Thread> {
  assertMessagingEnabled();
  // D'abord la conversation : celle d'autrui répond « introuvable ».
  const conversation = await viewConversation(conversationId);
  return { conversation, page: await readMessages(user, conversationId, before) };
}

/** La même, ou `null` quand la conversation n'est pas la sienne : la page répond « introuvable ». */
export async function openThread(user: CurrentUser, conversationId: string): Promise<Thread | null> {
  try {
    return await readThread(user, conversationId);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") return null;
    throw error;
  }
}

/** Le même `client_id` renvoyé après une coupure rend le message déjà enregistré. */
export async function sendMessage(user: CurrentUser, conversationId: string, body: SendMessageBody): Promise<Message> {
  assertMessagingEnabled();
  await assertOpen("messaging.open");
  const { data, error } = await createAdminSupabase().rpc("send_message", {
    p_actor_id: user.id,
    p_conversation_id: conversationId,
    p_client_id: body.client_id,
    p_content: body.content,
    p_salt: body.salt,
    p_iv: body.iv,
    p_sender_key: body.sender_key,
    p_recipient_key: body.recipient_key,
  });
  if (error) throw fromMessagingDatabase(error);
  const sent = data[0];
  if (!sent) throw new AppError("INTERNAL", { message: "envoi sans réponse" });
  return {
    id: sent.id,
    clientId: body.client_id,
    mine: true,
    content: body.content,
    createdAt: sent.created_at,
    sealed: {
      version: CIPHER_VERSION,
      salt: body.salt,
      iv: body.iv,
      senderKey: body.sender_key,
      recipientKey: body.recipient_key,
    },
  };
}
