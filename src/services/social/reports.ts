import "server-only";

import type { CurrentUser } from "@/lib/auth/current-user";
import { createAdminSupabase } from "@/lib/supabase/admin";
import type { ReportBody } from "@/lib/validations/social";
import { assertOpensMessage } from "@/services/messaging/reported";

import { assertSocialEnabled, fromSocialDatabase } from "./errors";

/**
 * Enregistre un signalement. Signaler deux fois la même chose ne fait rien de plus. Pour un message
 * chiffré, la clé remise doit l'ouvrir : la modération lira ce que la personne a reçu.
 */
export async function fileReport(user: CurrentUser, input: ReportBody): Promise<void> {
  assertSocialEnabled();
  const messageKey = input.target_type === "message" ? input.message_key : undefined;
  if (input.target_type === "message") await assertOpensMessage(user.id, input.target_id, messageKey);
  const { error } = await createAdminSupabase().rpc("file_report", {
    p_actor_id: user.id,
    p_target_type: input.target_type,
    p_target_id: input.target_id,
    p_reason: input.reason,
    ...(messageKey ? { p_message_key: messageKey } : {}),
  });
  if (error) throw fromSocialDatabase(error);
}
