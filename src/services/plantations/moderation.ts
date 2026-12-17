import "server-only";

import { revalidateTag } from "next/cache";

import { cacheTags } from "@/constants/cache-tags";
import type { CurrentUser } from "@/lib/auth/current-user";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import { staffRoles } from "@/lib/security/route-policy";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { displayStatus, type DisplayStatus } from "@/lib/utils/plantation-status";
import type { ModerationInput, PlantationStatus } from "@/lib/validations/plantation";

import { fromDatabase } from "./errors";
import { pathsOf, publishFiles, unpublishPlantation } from "./photos";

type Context = {
  /** La personne qui décide. */
  actor: CurrentUser;
  /** En-têtes de sa requête, pour le journal d'audit. */
  headers: Headers;
};

type Action = ModerationInput["action"];

export type ModerationResult = { id: string; status: PlantationStatus };

/** Ce que chaque décision écrit sur la déclaration. */
function changeFor(input: ModerationInput) {
  switch (input.action) {
    case "approve":
      return { status: "approved", moderation_note: null, correction_requested_at: null } as const;
    case "reject":
      return { status: "rejected", moderation_note: input.reason, correction_requested_at: null } as const;
    case "request_correction":
      return {
        status: "rejected",
        moderation_note: input.message,
        correction_requested_at: new Date().toISOString(),
      } as const;
    case "flag":
      return { status: "flagged", moderation_note: input.reason ?? null, correction_requested_at: null } as const;
  }
}

/** L'état dans lequel chaque décision laisse la déclaration, tel qu'on le lit. */
const outcomes: Record<Action, DisplayStatus> = {
  approve: "approved",
  reject: "rejected",
  request_correction: "correction",
  flag: "flagged",
};

/** Le motif écrit par la personne qui modère, pour le journal d'audit. */
function reasonOf(input: ModerationInput): string | undefined {
  switch (input.action) {
    case "approve":
      return undefined;
    case "request_correction":
      return input.message;
    default:
      return input.reason;
  }
}

/** Notification envoyée au planteur. Un signalement est affaire interne : il n'en envoie pas. */
const notifications: Record<Action, string | null> = {
  approve: "plantation.approved",
  reject: "plantation.rejected",
  request_correction: "plantation.correction_requested",
  flag: null,
};

async function notifyPlanter(userId: string | null, action: Action, plantationId: string): Promise<void> {
  const type = notifications[action];
  if (!type || !userId) return;

  // Le motif n'est pas recopié : la personne le lit sur sa déclaration.
  const { error } = await createAdminSupabase()
    .from("notifications")
    .insert({ user_id: userId, type, payload: { plantation_id: plantationId } });
  if (error) logger.error("plantation.notification_failed", { plantationId, type, error });
}

/** Après un échec d'approbation : les fichiers copiés repartent, sauf si quelqu'un d'autre a approuvé. */
async function withdrawUnlessApproved(id: string): Promise<void> {
  const { data, error } = await createAdminSupabase().from("plantations").select("status").eq("id", id).maybeSingle();
  if (error) {
    logger.error("plantation.withdrawal_skipped", { plantationId: id, error });
    return;
  }
  if (data?.status !== "approved") await unpublishPlantation(id);
}

function refreshPublicData(published: boolean): void {
  // Une publication peut attendre le prochain rendu. Un retrait ne doit plus être servi.
  const profile = published ? "max" : { expire: 0 };
  revalidateTag(cacheTags.statistics, profile);
  revalidateTag(cacheTags.map, profile);
}

/**
 * Applique une décision de modération : approuver, refuser, demander une correction, signaler.
 *
 * Le rôle est vérifié ici, puis par la RLS : la décision est écrite avec la session de la
 * personne qui modère. La clé Service Role ne sert qu'aux fichiers et à la notification.
 */
export async function moderatePlantation(
  id: string,
  input: ModerationInput,
  { actor, headers }: Context,
): Promise<ModerationResult> {
  if (actor.status !== "active" || !staffRoles.some((role) => actor.roles.includes(role))) {
    throw new AppError("FORBIDDEN");
  }

  const supabase = await createServerSupabase();
  const { data: plantation, error } = await supabase
    .from("plantations")
    .select(
      "status, correction_requested_at, user_id, photo:plantation_photos!plantations_primary_photo_fk(storage_path, thumbnail_path, medium_path)",
    )
    .eq("id", id)
    .maybeSingle();

  if (error) throw fromDatabase(error);
  if (!plantation) throw new AppError("NOT_FOUND");

  // Une déclaration déjà dans l'état demandé a déjà été traitée : la même décision ne se prend pas deux fois.
  if (displayStatus(plantation) === outcomes[input.action]) throw new AppError("CONFLICT");

  const publishing = input.action === "approve";
  const own = plantation.user_id === actor.id;
  if (publishing) {
    // La base le refuse aussi. Vérifié avant de copier la moindre photo vers le bucket public.
    if (own && !actor.roles.includes("superadmin")) throw new AppError("FORBIDDEN", { message: "son propre arbre" });
    if (!plantation.photo) throw new AppError("CONFLICT");
    // Les fichiers d'abord : une plantation n'est jamais approuvée sans sa photo en ligne.
    await publishFiles(pathsOf(plantation.photo));
  }

  // Rien n'est décidé si la déclaration ou sa photo ont changé depuis qu'elle a été affichée.
  const change = changeFor(input);
  const written = await supabase
    .from("plantations")
    .update(change)
    .eq("id", id)
    .eq("updated_at", input.seen_at)
    .select("id");

  if (written.error || written.data.length === 0) {
    if (publishing) await withdrawUnlessApproved(id);
    throw written.error ? fromDatabase(written.error) : new AppError("CONFLICT");
  }

  const reason = reasonOf(input);
  const wasPublic = plantation.status === "approved";
  if (wasPublic) await unpublishPlantation(id);
  if (publishing || wasPublic) refreshPublicData(publishing);

  await Promise.all([
    notifyPlanter(plantation.user_id, input.action, id),
    recordAudit({
      action: `plantation.${input.action}`,
      entity: "plantation",
      entityId: id,
      actorId: actor.id,
      headers,
      metadata: {
        from: plantation.status,
        to: change.status,
        ...(reason ? { reason } : {}),
        ...(publishing && own ? { self: true } : {}),
      },
    }),
  ]);

  return { id, status: change.status };
}

type Decision<A extends Action> = Omit<Extract<ModerationInput, { action: A }>, "action">;

export const approvePlantation = (id: string, decision: Decision<"approve">, context: Context) =>
  moderatePlantation(id, { action: "approve", ...decision }, context);

export const rejectPlantation = (id: string, decision: Decision<"reject">, context: Context) =>
  moderatePlantation(id, { action: "reject", ...decision }, context);

export const requestCorrection = (id: string, decision: Decision<"request_correction">, context: Context) =>
  moderatePlantation(id, { action: "request_correction", ...decision }, context);

export const flagPlantation = (id: string, decision: Decision<"flag">, context: Context) =>
  moderatePlantation(id, { action: "flag", ...decision }, context);
