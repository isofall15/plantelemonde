import "server-only";

// Les messages signalés : les seuls que le serveur ouvre, avec la clé que la personne a remise. La
// base efface cette clé quand le signalement est traité.

import { openWithMessageKey } from "@/lib/messaging/crypto";
import { AppError } from "@/lib/security/errors";
import { createAdminSupabase } from "@/lib/supabase/admin";

import { fromMessagingDatabase } from "./errors";
import { SEALED_COLUMNS, sealedOf } from "./sealed";

const COLUMNS = `id, conversation_id, client_id, author_id, content, status, ${SEALED_COLUMNS}`;

/**
 * Avant d'enregistrer un signalement : le message est bien un message reçu par cette personne, et
 * la clé qu'elle remet l'ouvre. Sans cela, on pourrait faire lire à la modération n'importe quoi.
 */
export async function assertOpensMessage(userId: string, messageId: string, key: string | undefined): Promise<void> {
  const admin = createAdminSupabase();
  const { data: message, error } = await admin.from("messages").select(COLUMNS).eq("id", messageId).maybeSingle();
  if (error) throw fromMessagingDatabase(error);
  if (!message || message.author_id === userId) throw new AppError("NOT_FOUND");

  // Un message d'une conversation dont on n'est pas répond comme s'il n'existait pas.
  const { data: participant, error: unreadable } = await admin
    .from("conversation_participants")
    .select("user_id")
    .eq("conversation_id", message.conversation_id)
    .eq("user_id", userId)
    .maybeSingle();
  if (unreadable) throw fromMessagingDatabase(unreadable);
  if (!participant) throw new AppError("NOT_FOUND");

  const sealed = sealedOf(message);
  if (!sealed) return;
  const context = { conversationId: message.conversation_id, authorId: message.author_id, clientId: message.client_id };
  if (!key || (await openWithMessageKey(message.content, sealed, context, key)) === null) {
    throw new AppError("VALIDATION_FAILED", { fields: ["body.message_key"] });
  }
}

export type ReportedMessage = { id: string; authorId: string; text: string | null; visible: boolean };

/** Ce que la modération lit des messages signalés. L'appelant a vérifié son rôle. */
export async function readReportedMessages(ids: string[]): Promise<ReportedMessage[]> {
  if (ids.length === 0) return [];
  const admin = createAdminSupabase();
  const [messages, keys] = await Promise.all([
    admin.from("messages").select(COLUMNS).in("id", ids).limit(50),
    admin.from("reported_message_keys").select("message_id, message_key").in("message_id", ids).limit(50),
  ]);
  if (messages.error) throw fromMessagingDatabase(messages.error);
  if (keys.error) throw fromMessagingDatabase(keys.error);
  const keyOf = new Map(keys.data.map((row) => [row.message_id, row.message_key]));

  return Promise.all(
    messages.data.map(async (row) => {
      const sealed = sealedOf(row);
      const key = keyOf.get(row.id);
      const context = { conversationId: row.conversation_id, authorId: row.author_id, clientId: row.client_id };
      const text = !sealed
        ? row.content
        : key
          ? await openWithMessageKey(row.content, sealed, context, key)
          : null;
      return { id: row.id, authorId: row.author_id, text, visible: row.status === "visible" };
    }),
  );
}
