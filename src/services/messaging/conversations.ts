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
import type { BlockBody, StartConversationBody } from "@/lib/validations/messaging";

import { assertMessagingEnabled, fromMessagingDatabase } from "./errors";
import { sealedSchema } from "./sealed";
import { assertOpen } from "@/services/settings/read";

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
  await assertOpen("messaging.open");
  const { data, error } = await createAdminSupabase().rpc("start_conversation", {
    p_actor_id: user.id,
    p_other_id: recipientId,
  });
  if (error) throw fromMessagingDatabase(error);
  return { id: data };
}

/** La boutique ouverte au public dont on parle, et ce qui sert de contexte à la conversation. */
async function subjectOf(about: Exclude<StartConversationBody, { recipient_id: string }>) {
  const admin = createAdminSupabase();
  if ("shop_id" in about) return { shopId: about.shop_id, type: "shop" as const, id: about.shop_id };
  const product = await admin.from("public_products").select("shop_id").eq("id", about.product_id).maybeSingle();
  if (product.error) throw fromMessagingDatabase(product.error);
  if (!product.data?.shop_id) throw new AppError("NOT_FOUND");
  return { shopId: product.data.shop_id, type: "product" as const, id: about.product_id };
}

/** Écrit au vendeur d'un produit ou d'une boutique visible du public, avec ce contexte. */
async function startConversationAbout(
  user: CurrentUser,
  about: Exclude<StartConversationBody, { recipient_id: string }>,
): Promise<{ id: string }> {
  assertMessagingEnabled();
  await assertOpen("messaging.open");
  const subject = await subjectOf(about);
  const admin = createAdminSupabase();
  const open = await admin.from("public_shops").select("id").eq("id", subject.shopId).maybeSingle();
  if (open.error) throw fromMessagingDatabase(open.error);
  if (!open.data) throw new AppError("NOT_FOUND");
  const shop = await admin.from("shops").select("owner_id").eq("id", subject.shopId).maybeSingle();
  if (shop.error) throw fromMessagingDatabase(shop.error);
  const owner = shop.data?.owner_id;
  if (!owner) throw new AppError("NOT_FOUND");
  if (owner === user.id) throw new AppError("CONFLICT", { fields: ["messaging.self"] });

  const { data, error } = await admin.rpc("start_conversation", {
    p_actor_id: user.id,
    p_other_id: owner,
    p_context_type: subject.type,
    p_context_id: subject.id,
  });
  if (error) throw fromMessagingDatabase(error);
  return { id: data };
}

export function openConversation(user: CurrentUser, body: StartConversationBody): Promise<{ id: string }> {
  return "recipient_id" in body ? startConversation(user, body.recipient_id) : startConversationAbout(user, body);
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
