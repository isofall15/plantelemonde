import "server-only";

// De quoi parle une conversation ouverte depuis la marketplace : le produit ou la boutique.

import type { ConversationContext } from "@/lib/messaging/types";
import { createServerSupabase } from "@/lib/supabase/server";

import { assertMessagingEnabled, fromMessagingDatabase } from "./errors";

/** `null` pour une conversation sans contexte, ou qui n'est pas la sienne. */
export async function readContext(conversationId: string): Promise<ConversationContext | null> {
  assertMessagingEnabled();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("conversation_contexts", { p_ids: [conversationId] });
  if (error) throw fromMessagingDatabase(error);
  const row = data[0];
  if (!row) return null;
  return {
    type: row.context_type === "product" ? "product" : "shop",
    id: row.context_id,
    // La fonction rend `null` pour un produit ou une boutique retirés.
    label: row.label ?? null,
    visible: row.visible,
  };
}
