import "server-only";

import { randomUUID } from "node:crypto";

import { revalidateTag } from "next/cache";

import { cacheTags } from "@/constants/cache-tags";
import { PRODUCT_PHOTO_BUCKET, SHOP_LOGO_BUCKET } from "@/constants/storage";
import type { CurrentUser } from "@/lib/auth/current-user";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { authFailure, privilegedAuth } from "@/services/auth/clients";
import { enforceEmailLimit } from "@/services/auth/limits";
import { fromDatabase, wasRefused } from "@/services/plantations/errors";
import { PENDING_BUCKET, PUBLIC_BUCKET, pathsOf, removeFiles } from "@/services/plantations/photos";

import { AVATAR_BUCKET } from "./avatar";
import { removeFolder } from "./folders";

// Suppression d'un compte par la personne qui le porte. Ce qui est gardé et ce qui part :
// docs/SECURITY.md, section 10.3.

const PAGE_SIZE = 200;
/** Dossier des photos d'arbres dont l'auteur a supprimé son compte. */
export const ANONYMOUS_FOLDER = "anonyme";

const photoBuckets = [PENDING_BUCKET, PUBLIC_BUCKET] as const;

type Photo = { id: string; storage_path: string; thumbnail_path: string; medium_path: string };

async function assertPassword(user: CurrentUser, password: string): Promise<void> {
  if (!user.email) throw new AppError("FORBIDDEN", { message: "compte sans adresse e-mail" });
  await enforceEmailLimit("deleteAccount", user.email);

  const auth = privilegedAuth();
  const { data, error } = await auth.signInWithPassword({ email: user.email, password });
  if (error) {
    throw error.code === "invalid_credentials"
      ? new AppError("INVALID_CREDENTIALS", { fields: ["password"] })
      : authFailure(error);
  }

  // Cette session n'a servi qu'à vérifier le mot de passe.
  const closed = await auth.signOut({ scope: "local" });
  if (closed.error) logger.warn("account.check_session_not_closed", { error: closed.error });
  if (data.user.id !== user.id) throw new AppError("FORBIDDEN", { message: "session d'un autre compte" });
}

/** Les photos principales des arbres approuvés de cette personne : les seules qui resteront. */
async function keptPhotos(userId: string): Promise<{ plantationId: string; photo: Photo }[]> {
  const admin = createAdminSupabase();
  const kept = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await admin
      .from("plantations")
      .select("id, photo:plantation_photos!plantations_primary_photo_fk(id, storage_path, thumbnail_path, medium_path)")
      .eq("user_id", userId)
      .eq("status", "approved")
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw fromDatabase(error);

    for (const row of data) if (row.photo) kept.push({ plantationId: row.id, photo: row.photo });
    if (data.length < PAGE_SIZE) return kept;
  }
}

/** Les mêmes photos, sous des noms qui ne contiennent plus l'identifiant du compte. */
function renamed(plantationId: string, photo: Photo) {
  const base = `${ANONYMOUS_FOLDER}/${plantationId}/${randomUUID()}`;
  const names = new Map(pathsOf(photo).map((path, index) => [path, `${base}-${index}.webp`]));
  return {
    names,
    move: {
      id: photo.id,
      storage_path: names.get(photo.storage_path)!,
      thumbnail_path: names.get(photo.thumbnail_path)!,
      medium_path: names.get(photo.medium_path)!,
    },
  };
}

const isMissing = (error: { message: string }) => /not found/i.test(error.message);

async function discard(created: readonly string[]): Promise<void> {
  await Promise.all(photoBuckets.map((bucket) => removeFiles(bucket, created)));
}

/**
 * Copie les photos gardées sous leurs nouveaux noms, dans les deux buckets : le public les montre,
 * l'autre permet de les republier après un passage en modération. Rien n'est effacé ici.
 */
async function copyKeptPhotos(userId: string) {
  const moves: Photo[] = [];
  const created: string[] = [];
  const admin = createAdminSupabase();

  try {
    for (const { plantationId, photo } of await keptPhotos(userId)) {
      const { names, move } = renamed(plantationId, photo);
      for (const [from, to] of names) {
        created.push(to);
        for (const bucket of photoBuckets) {
          const { error } = await admin.storage.from(bucket).copy(from, to);
          if (!error) continue;
          // Un fichier déjà perdu ne doit pas empêcher quelqu'un de partir.
          if (isMissing(error)) {
            logger.warn("account.photo_missing", { bucket, plantationId });
            continue;
          }
          throw new AppError("SERVICE_UNAVAILABLE", { message: "copie d'une photo impossible", cause: error });
        }
      }
      moves.push(move);
    }
  } catch (error) {
    await discard(created);
    throw error;
  }
  return { moves, created };
}

/**
 * Supprime le compte de cette personne, qui vient de redonner son mot de passe. Ses arbres
 * approuvés restent comptés, sans plus rien qui dise de qui ils sont ; tout le reste part.
 */
export async function deleteOwnAccount(user: CurrentUser, password: string, headers: Headers): Promise<void> {
  if (user.roles.includes("superadmin")) {
    throw new AppError("FORBIDDEN", { message: "un superadministrateur ne supprime pas son propre compte" });
  }
  await assertPassword(user, password);

  const { moves, created } = await copyKeptPhotos(user.id);
  const { error } = await createAdminSupabase().rpc("delete_account", { p_user_id: user.id, p_photos: moves });
  if (error) {
    // Sans refus net de la base, la transaction a peut-être abouti : les copies sont alors les photos.
    if (wasRefused(error)) await discard(created);
    throw fromDatabase(error);
  }

  const buckets = [...photoBuckets, AVATAR_BUCKET, SHOP_LOGO_BUCKET, PRODUCT_PHOTO_BUCKET];
  await Promise.all(buckets.map((bucket) => removeFolder(bucket, user.id)));

  // Le nom, la photo de profil et les adresses des photos ne doivent plus être servis.
  revalidateTag(cacheTags.statistics, { expire: 0 });
  revalidateTag(cacheTags.map, { expire: 0 });
  await recordAudit({ action: "account.delete", entity: "user", entityId: user.id, actorId: user.id, headers });
}
