import "server-only";

// Les conversations d'une personne. On lit avec sa session (la base ne rend que les siennes), on
// écrit par les fonctions réservées au serveur, qui la revérifient.

import { z } from "zod";

import { messagingLimits, type ConversationAction } from "@/constants/messaging";
import { AVATAR_BUCKET } from "@/constants/storage";
import type { CurrentUser } from "@/lib/auth/current-user";
import { fullName } from "@/lib/gallery/cards";
import type { ConversationPage, ConversationView } from "@/lib/messaging/types";
import { AppError } from "@/lib/security/errors";
import { decodeSocialCursor, encodeSocialCursor } from "@/lib/social/cursor";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import type { BlockBody } from "@/lib/validations/messaging";

import { assertMessagingEnabled, fromMessagingDatabase } from "./errors";
import { sealedSchema } from "./sealed";

const viewSchema = z.object({
  id: z.uuid(),
  other_id: z.uuid(),
  first_name: z.string().nullable(),
  last_name: z.string().nullable(),
  avatar_path: z.string().nullable(),
  other_active: z.boolean(),
  archived: z.boolean(),
  blocked_by_me: z.boolean(),
  blocked_me: z.boolean(),
  muted: z.boolean(),
  my_key: z.uuid().nullable(),
  other_key: z.uuid().nullable(),
  keys: z.record(z.string(), z.string()),
});

type Supabase = Awaited<ReturnType<typeof createServerSupabase>>;

const avatarUrl = (supabase: Supabase, path: string | null) =>
  path ? supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl : null;

/** Ses conversations, la plus récente d'abord. */
export async function listConversations({
  archived = false,
  cursor,
}: { archived?: boolean; cursor?: string | undefined } = {}): Promise<ConversationPage> {
  assertMessagingEnabled();
  // Un curseur illisible ramène au début.
  const after = cursor ? decodeSocialCursor(cursor) : null;
  const size = messagingLimits.conversationsPageSize;
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("conversation_list", {
    p_archived: archived,
    p_limit: size + 1,
    ...(after ? { p_after_at: after[0], p_after_id: after[1] } : {}),
  });
  if (error) throw fromMessagingDatabase(error);

  const page = data.slice(0, size);
  const last = page.at(-1);
  return {
    items: page.map((row) => ({
      id: row.id,
      other: { id: row.other_id, name: fullName(row.first_name, row.last_name), avatar: avatarUrl(supabase, row.avatar_path) },
      // La fonction rend des colonnes vides quand le dernier message a été retiré.
      lastMessage: row.last_content
        ? {
            content: row.last_content,
            mine: row.last_author_id !== row.other_id,
            clientId: row.last_client_id,
            sealed: sealedSchema.nullable().parse(row.last_sealed),
            peerKey: row.last_peer_key,
          }
        : null,
      lastAt: row.last_at,
      unread: row.unread,
    })),
    nextCursor: data.length > size && last ? encodeSocialCursor([last.last_at, last.id]) : null,
  };
}

/** Une de ses conversations. Toute autre répond « introuvable », comme si elle n'existait pas. */
export async function viewConversation(id: string): Promise<ConversationView> {
  assertMessagingEnabled();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("conversation_view", { p_conversation_id: id });
  if (error) throw fromMessagingDatabase(error);
  if (!data) throw new AppError("NOT_FOUND");
  const row = viewSchema.parse(data);
  const otherKey = row.other_key ? row.keys[row.other_key] : undefined;
  return {
    id: row.id,
    other: {
      id: row.other_id,
      name: fullName(row.first_name, row.last_name),
      avatar: avatarUrl(supabase, row.avatar_path),
      active: row.other_active,
    },
    archived: row.archived,
    blockedByMe: row.blocked_by_me,
    blockedMe: row.blocked_me,
    muted: row.muted,
    keys: {
      mine: row.my_key,
      other: row.other_key && otherKey ? { id: row.other_key, publicKey: otherKey } : null,
    },
    publicKeys: row.keys,
  };
}

export async function startConversation(user: CurrentUser, recipientId: string): Promise<{ id: string }> {
  assertMessagingEnabled();
  const { data, error } = await createAdminSupabase().rpc("start_conversation", {
    p_actor_id: user.id,
    p_other_id: recipientId,
  });
  if (error) throw fromMessagingDatabase(error);
  return { id: data };
}

/** Marquer comme lue, archiver, ressortir, ou supprimer de son côté. */
export async function actOnConversation(user: CurrentUser, id: string, action: ConversationAction): Promise<void> {
  assertMessagingEnabled();
  const admin = createAdminSupabase();
  const { data, error } =
    action === "read"
      ? await admin.rpc("read_conversation", { p_actor_id: user.id, p_conversation_id: id })
      : await admin.rpc("file_conversation", { p_actor_id: user.id, p_conversation_id: id, p_action: action });
  if (error) throw fromMessagingDatabase(error);
  if (!data) throw new AppError("NOT_FOUND");
}

export async function setBlock(user: CurrentUser, { user_id, blocked }: BlockBody): Promise<void> {
  assertMessagingEnabled();
  const { error } = await createAdminSupabase().rpc("set_block", {
    p_actor_id: user.id,
    p_other_id: user_id,
    p_blocked: blocked,
  });
  if (error) throw fromMessagingDatabase(error);
}
