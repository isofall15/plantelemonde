import "server-only";

import type { ReactionType } from "@/constants/social";
import type { CurrentUser } from "@/lib/auth/current-user";
import { AppError } from "@/lib/security/errors";
import type { ReactionState } from "@/lib/social/types";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";

import { readSocialCounts } from "./counts";
import { assertSocialEnabled, fromSocialDatabase } from "./errors";

/** Les réactions que la personne a posées sur cet arbre. Lues avec sa session, sous la RLS. */
export async function listOwnReactions(user: CurrentUser, plantationId: string): Promise<ReactionType[]> {
  assertSocialEnabled();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("reactions")
    .select("type")
    .eq("plantation_id", plantationId)
    .eq("user_id", user.id)
    .limit(10);
  if (error) throw fromSocialDatabase(error);
  return data.map((row) => row.type);
}

/** Pose ou retire une réaction, et rend les compteurs à jour. */
export async function toggleReaction(
  user: CurrentUser,
  plantationId: string,
  type: ReactionType,
): Promise<ReactionState> {
  assertSocialEnabled();
  const { data, error } = await createAdminSupabase().rpc("toggle_reaction", {
    p_actor_id: user.id,
    p_plantation_id: plantationId,
    p_type: type,
  });
  if (error) throw fromSocialDatabase(error);

  const counts = (await readSocialCounts([plantationId])).get(plantationId);
  if (!counts) throw new AppError("SERVICE_UNAVAILABLE", { message: "compteurs illisibles après une réaction" });
  return { active: data, counts };
}
