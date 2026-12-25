import "server-only";

// Les commentaires vus par la modération : masquer, rétablir, supprimer. La base revérifie le rôle
// (moderate_comment).

import { adminLimits } from "@/constants/limits";
import type { CurrentUser } from "@/lib/auth/current-user";
import { fullName } from "@/lib/gallery/cards";
import { recordAudit } from "@/lib/security/audit";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { afterCursor } from "@/services/plantations/cursor";
import { fromSocialDatabase } from "@/services/social/errors";

import { assertStaff } from "./access";
import { pageOf, readCursor, type Page } from "./list";

export type CommentStatus = "visible" | "hidden" | "deleted";

export type AdminComment = {
  id: string;
  plantationId: string;
  author: string;
  text: string;
  status: CommentStatus;
  createdAt: string;
};

export async function listComments(
  viewer: CurrentUser,
  search: { etat: CommentStatus; suite?: string | undefined },
): Promise<Page<AdminComment>> {
  assertStaff(viewer);
  let query = createAdminSupabase()
    .from("comments")
    .select("id, plantation_id, content, status, created_at, author:profiles!inner(first_name, last_name)")
    .eq("status", search.etat);
  const cursor = readCursor(search.suite);
  if (cursor) query = query.or(afterCursor("created_at", cursor, false));
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(adminLimits.pageSize + 1);
  if (error) throw fromSocialDatabase(error);

  return pageOf(
    data,
    adminLimits.pageSize,
    (row) => [row.created_at, row.id],
    (row) => ({
      id: row.id,
      plantationId: row.plantation_id,
      author: fullName(row.author.first_name, row.author.last_name),
      text: row.content,
      status: row.status,
      createdAt: row.created_at,
    }),
  );
}

async function moderate(
  actor: CurrentUser,
  id: string,
  action: "hide" | "restore" | "delete",
  headers: Headers,
  reason?: string,
): Promise<void> {
  assertStaff(actor);
  const { error } = await createAdminSupabase().rpc("moderate_comment", {
    p_actor_id: actor.id,
    p_comment_id: id,
    p_action: action,
  });
  if (error) throw fromSocialDatabase(error);
  await recordAudit({
    action: action === "delete" ? "comment.remove" : `comment.${action}`,
    entity: "comment",
    entityId: id,
    actorId: actor.id,
    headers,
    metadata: reason ? { reason } : {},
  });
}

export const moderateComment = (actor: CurrentUser, input: { id: string; action: "hide" | "restore" }, headers: Headers) =>
  moderate(actor, input.id, input.action, headers);

export const deleteCommentAsStaff = (actor: CurrentUser, input: { id: string; reason: string }, headers: Headers) =>
  moderate(actor, input.id, "delete", headers, input.reason);
