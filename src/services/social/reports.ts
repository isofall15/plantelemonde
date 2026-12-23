import "server-only";

import type { CurrentUser } from "@/lib/auth/current-user";
import { createAdminSupabase } from "@/lib/supabase/admin";
import type { ReportBody } from "@/lib/validations/social";

import { assertSocialEnabled, fromSocialDatabase } from "./errors";

/** Enregistre un signalement. Signaler deux fois la même chose ne fait rien de plus. */
export async function fileReport(user: CurrentUser, input: ReportBody): Promise<void> {
  assertSocialEnabled();
  const { error } = await createAdminSupabase().rpc("file_report", {
    p_actor_id: user.id,
    p_target_type: input.target_type,
    p_target_id: input.target_id,
    p_reason: input.reason,
  });
  if (error) throw fromSocialDatabase(error);
}
