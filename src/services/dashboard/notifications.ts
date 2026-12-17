import "server-only";

import { z } from "zod";

import { dashboardLimits } from "@/constants/limits";
import { createServerSupabase } from "@/lib/supabase/server";
import { fromDatabase } from "@/services/plantations/errors";

// Les décisions de modération annoncées au planteur (src/services/plantations/moderation.ts et
// src/services/admin/remove.ts).
// Les autres notifications arriveront au Prompt 19.
const kinds = {
  "plantation.approved": "approved",
  "plantation.rejected": "rejected",
  "plantation.correction_requested": "correction",
  "plantation.removed": "removed",
} as const;

type StoredType = keyof typeof kinds;

const types = Object.keys(kinds) as StoredType[];
const payloadSchema = z.object({ plantation_id: z.uuid() });
const removalSchema = z.object({ reason: z.string().min(1) });

export type NotificationItem = {
  id: string;
  kind: (typeof kinds)[StoredType];
  read: boolean;
  createdAt: string;
  /** L'arbre concerné, ou `null` s'il n'existe plus : la ligne ne mène alors nulle part. */
  plantationId: string | null;
  /** Pourquoi l'arbre a été retiré. Les autres motifs se lisent sur la fiche de l'arbre. */
  reason?: string;
};

export type NotificationSummary = {
  items: NotificationItem[];
  unread: number;
};

/** Les dernières décisions de modération sur les arbres de cette personne. */
export async function listModerationNotifications(userId: string): Promise<NotificationSummary> {
  const supabase = await createServerSupabase();
  const [latest, unread] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, type, payload, is_read, created_at")
      .eq("user_id", userId)
      .in("type", types)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(dashboardLimits.notifications),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .in("type", types)
      .eq("is_read", false),
  ]);
  if (latest.error) throw fromDatabase(latest.error);
  if (unread.error) throw fromDatabase(unread.error);

  const targets = new Map(
    latest.data.flatMap((row) => {
      const payload = payloadSchema.safeParse(row.payload);
      return payload.success ? [[row.id, payload.data.plantation_id] as const] : [];
    }),
  );

  let existing = new Set<string>();
  const ids = [...new Set(targets.values())];
  if (ids.length > 0) {
    const found = await supabase.from("plantations").select("id").eq("user_id", userId).in("id", ids).limit(ids.length);
    if (found.error) throw fromDatabase(found.error);
    existing = new Set(found.data.map((row) => row.id));
  }

  return {
    items: latest.data.map((row) => {
      const target = targets.get(row.id);
      const removal = row.type === "plantation.removed" ? removalSchema.safeParse(row.payload) : null;
      return {
        ...(removal?.success ? { reason: removal.data.reason } : {}),
        id: row.id,
        kind: kinds[row.type as StoredType],
        read: row.is_read,
        createdAt: row.created_at,
        plantationId: target && existing.has(target) ? target : null,
      };
    }),
    unread: unread.count ?? 0,
  };
}

// Avec la session de la personne : la RLS ne lui ouvre que ses notifications, et que `is_read`.

export async function markNotificationRead(userId: string, id: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.from("notifications").update({ is_read: true }).eq("id", id).eq("user_id", userId);
  if (error) throw fromDatabase(error);
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("user_id", userId)
    .eq("is_read", false);
  if (error) throw fromDatabase(error);
}
