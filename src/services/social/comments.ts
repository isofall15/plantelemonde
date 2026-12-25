import "server-only";

import { z } from "zod";

import { AVATAR_BUCKET } from "@/constants/storage";
import { socialLimits } from "@/constants/social";
import type { CurrentUser } from "@/lib/auth/current-user";
import { fullName } from "@/lib/gallery/cards";
import { AppError } from "@/lib/security/errors";
import { getClientIp } from "@/lib/security/ip";
import { verifyTurnstile } from "@/lib/security/turnstile";
import { decodeSocialCursor, encodeSocialCursor } from "@/lib/social/cursor";
import type { CommentPage } from "@/lib/social/types";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createPublicSupabase } from "@/lib/supabase/public";
import type { CommentBody } from "@/lib/validations/social";

import { assertSocialEnabled, fromSocialDatabase } from "./errors";
import { assertOpen } from "@/services/settings/read";

const rowSchema = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      content: z.string(),
      created_at: z.string(),
      author_id: z.uuid(),
      first_name: z.string().nullable(),
      last_name: z.string().nullable(),
      avatar_path: z.string().nullable(),
    }),
  ),
  more: z.boolean(),
});

/** Les commentaires visibles d'un arbre publié, du plus récent au plus ancien. Lecture publique. */
export async function listComments(plantationId: string, cursor?: string): Promise<CommentPage> {
  assertSocialEnabled();
  const before = cursor === undefined ? null : decodeSocialCursor(cursor);
  if (cursor !== undefined && !before) throw new AppError("VALIDATION_FAILED", { fields: ["query.cursor"] });

  const supabase = createPublicSupabase();
  const { data, error } = await supabase.rpc("plantation_comments", {
    p_plantation_id: plantationId,
    page_size: socialLimits.commentsPageSize,
    ...(before ? { before_at: before[0], before_id: before[1] } : {}),
  });
  if (error) throw fromSocialDatabase(error);
  const page = rowSchema.parse(data);

  const last = page.items.at(-1);
  return {
    items: page.items.map((row) => ({
      id: row.id,
      content: row.content,
      createdAt: row.created_at,
      author: {
        id: row.author_id,
        name: fullName(row.first_name, row.last_name),
        avatar: row.avatar_path ? supabase.storage.from(AVATAR_BUCKET).getPublicUrl(row.avatar_path).data.publicUrl : null,
      },
    })),
    nextCursor: page.more && last ? encodeSocialCursor([last.created_at, last.id]) : null,
  };
}

const link = /https?:\/\/|\bwww\./i;

/** Un envoi qui ressemble à du spam : un lien, ou beaucoup de commentaires en peu de temps. */
async function isSuspicious(userId: string, content: string): Promise<boolean> {
  if (link.test(content)) return true;
  const since = new Date(Date.now() - socialLimits.suspiciousWindowMinutes * 60_000).toISOString();
  const { count, error } = await createAdminSupabase()
    .from("comments")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", since);
  if (error) throw fromSocialDatabase(error);
  return (count ?? 0) >= socialLimits.suspiciousComments;
}

/**
 * Publie un commentaire. L'arbre publié, le doublon, le plafond horaire et les mots refusés sont
 * contrôlés par la base, dans la même transaction que l'écriture.
 */
export async function addComment(user: CurrentUser, input: CommentBody, headers: Headers): Promise<{ id: string }> {
  assertSocialEnabled();
  await assertOpen("comments.open");

  if (await isSuspicious(user.id, input.content)) {
    const verdict = input.captcha_token
      ? await verifyTurnstile(input.captcha_token, getClientIp(headers))
      : "invalid";
    if (verdict === "unavailable") throw new AppError("SERVICE_UNAVAILABLE", { message: "Turnstile indisponible" });
    if (verdict !== "valid") throw new AppError("CAPTCHA_REQUIRED");
  }

  const { data, error } = await createAdminSupabase().rpc("add_comment", {
    p_actor_id: user.id,
    p_plantation_id: input.plantation_id,
    p_content: input.content,
  });
  if (error) throw fromSocialDatabase(error);
  return { id: data };
}

/** Retire un commentaire de la personne. Celui d'un autre est « introuvable » pour elle. */
export async function deleteComment(user: CurrentUser, id: string): Promise<void> {
  assertSocialEnabled();
  const { data, error } = await createAdminSupabase().rpc("delete_comment", { p_actor_id: user.id, p_comment_id: id });
  if (error) throw fromSocialDatabase(error);
  if (!data) throw new AppError("NOT_FOUND");
}
