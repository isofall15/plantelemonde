import "server-only";

import type { CurrentUser } from "@/lib/auth/current-user";
import { notificationTypes } from "@/lib/social/notification-kinds";
import type { NotificationFeed } from "@/lib/social/types";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";

import { assertSocialEnabled, fromSocialDatabase } from "./errors";

/** Le canal secret de la personne, créé à sa première visite. */
async function channelOf(userId: string): Promise<string> {
  const admin = createAdminSupabase();
  const created = await admin
    .from("notification_channels")
    .upsert({ user_id: userId }, { onConflict: "user_id", ignoreDuplicates: true });
  if (created.error) throw fromSocialDatabase(created.error);

  const { data, error } = await admin.from("notification_channels").select("topic").eq("user_id", userId).single();
  if (error) throw fromSocialDatabase(error);
  return `notifications:${data.topic}`;
}

/** Ce que la cloche affiche : le nombre de nouvelles, et le canal qui annonce les suivantes. */
export async function readNotificationFeed(user: CurrentUser): Promise<NotificationFeed> {
  assertSocialEnabled();
  const supabase = await createServerSupabase();
  const [{ count, error }, channel] = await Promise.all([
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      // Les mêmes types que la liste : la cloche n'annonce rien qu'on ne puisse lire.
      .in("type", notificationTypes)
      .eq("is_read", false),
    channelOf(user.id),
  ]);
  if (error) throw fromSocialDatabase(error);
  return { unread: count ?? 0, channel };
}
