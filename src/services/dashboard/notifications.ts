import "server-only";

import { z } from "zod";

import { dashboardLimits } from "@/constants/limits";
import { socialLimits } from "@/constants/social";
import {
  notificationKinds,
  notificationTypes,
  type NotificationKind,
  type NotificationType,
} from "@/lib/social/notification-kinds";
import { createServerSupabase } from "@/lib/supabase/server";
import { afterCursor, decodeCursor, encodeCursor, type Cursor } from "@/services/plantations/cursor";
import { fromDatabase } from "@/services/plantations/errors";

const payloadSchema = z.object({ plantation_id: z.uuid() });
const removalSchema = z.object({ reason: z.string().min(1) });
const conversationSchema = z.object({ conversation_id: z.uuid() });

/** Ces nouvelles mènent à la fiche publique, où se lisent commentaires et réactions. */
const social = new Set<NotificationKind>(["comment", "reaction"]);

export type NotificationItem = {
  id: string;
  kind: NotificationKind;
  read: boolean;
  createdAt: string;
  /** L'arbre concerné, ou `null` s'il n'existe plus : la ligne ne mène alors nulle part. */
  plantationId: string | null;
  /** La fiche à ouvrir est la publique, où sont les commentaires et les réactions. */
  public?: true;
  /** Pourquoi l'arbre a été retiré. Les autres motifs se lisent sur la fiche de l'arbre. */
  reason?: string;
  /** La conversation à ouvrir, pour un message reçu. */
  conversationId?: string;
};

export type NotificationSummary = {
  items: NotificationItem[];
  unread: number;
};

export type NotificationPage = NotificationSummary & {
  /** À renvoyer pour les nouvelles plus anciennes ; `null` sur la dernière page. */
  nextCursor: string | null;
};

async function read(userId: string, limit: number, after: Cursor | null): Promise<NotificationPage> {
  const supabase = await createServerSupabase();
  let list = supabase
    .from("notifications")
    .select("id, type, payload, is_read, created_at")
    .eq("user_id", userId)
    .in("type", notificationTypes);
  if (after) list = list.or(afterCursor("created_at", after, false));

  const [latest, unread] = await Promise.all([
    // Une ligne de plus que la page : elle dit s'il y en a d'autres.
    list.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .in("type", notificationTypes)
      .eq("is_read", false),
  ]);
  if (latest.error) throw fromDatabase(latest.error);
  if (unread.error) throw fromDatabase(unread.error);
  const rows = latest.data.slice(0, limit);

  const targets = new Map(
    rows.flatMap((row) => {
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

  const items = rows.map((row): NotificationItem => {
    const target = targets.get(row.id);
    const kind = notificationKinds[row.type as NotificationType];
    const removal = kind === "removed" ? removalSchema.safeParse(row.payload) : null;
    const thread = kind === "message" ? conversationSchema.safeParse(row.payload) : null;
    return {
      ...(thread?.success ? { conversationId: thread.data.conversation_id } : {}),
      ...(removal?.success ? { reason: removal.data.reason } : {}),
      ...(social.has(kind) ? { public: true as const } : {}),
      id: row.id,
      kind,
      read: row.is_read,
      createdAt: row.created_at,
      plantationId: target && existing.has(target) ? target : null,
    };
  });

  const last = rows.at(-1);
  return {
    items,
    unread: unread.count ?? 0,
    nextCursor: latest.data.length > limit && last ? encodeCursor([last.created_at, last.id]) : null,
  };
}

/** Les dernières nouvelles, pour la vue d'ensemble. */
export async function listModerationNotifications(userId: string): Promise<NotificationSummary> {
  const { items, unread } = await read(userId, dashboardLimits.notifications, null);
  return { items, unread };
}

/** Toutes les nouvelles, page par page. Un curseur illisible ramène à la première page. */
export function listNotificationsPage(userId: string, cursor?: string): Promise<NotificationPage> {
  let after: Cursor | null = null;
  if (cursor) {
    try {
      after = decodeCursor(cursor);
    } catch {
      after = null;
    }
  }
  return read(userId, socialLimits.notificationsPageSize, after);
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
