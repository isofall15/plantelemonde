// Arbres posés directement en base pour les tests de l'espace personnel, avec leur photo.
import { randomBytes, randomUUID } from "node:crypto";

import sharp from "sharp";

import { trustedClient, type temporaryAccount } from "./session";

export type Account = Awaited<ReturnType<typeof temporaryAccount>>;
export type TreeStatus = "pending" | "approved" | "rejected" | "flagged";

type TreeFixture = {
  status?: TreeStatus;
  country?: string;
  city?: string;
  message?: string;
  note?: string;
  correction?: boolean;
  /**
   * `true` : une photo en attente de validation. `"public"` : une photo publiée, comme celle d'un
   * arbre approuvé, avec des fichiers d'un poids réaliste (la galerie les sert vraiment).
   */
  photo?: boolean | "public";
  plantedOn?: string;
  minutesAgo?: number;
  /** Date de déclaration fixe, pour une capture visuelle ; l'emporte sur `minutesAgo`. */
  declaredAt?: string;
};

const picture = () =>
  sharp({ create: { width: 960, height: 720, channels: 3, background: "#2e9e65" } })
    .webp()
    .toBuffer();

/**
 * Une image qui ressemble à une photo : du bruit adouci, donc un poids proche d'une vraie (≈ 26 Ko
 * à 480 px, ≈ 100 Ko à 960 px). Produite une fois par largeur : tous les arbres de test la partagent.
 */
const realisticPictures = new Map<number, Promise<Buffer>>();
const realistic = (width: number, height: number) => {
  let picture = realisticPictures.get(width);
  if (!picture) {
    picture = sharp(randomBytes(width * height * 3), { raw: { width, height, channels: 3 } })
      .blur(1.4)
      .webp({ quality: 72 })
      .toBuffer();
    realisticPictures.set(width, picture);
  }
  return picture;
};

async function addPhoto(userId: string, plantationId: string, bucket: "plantation-pending" | "plantation-public") {
  const db = trustedClient();
  const base = `${userId}/${plantationId}/${randomUUID()}`;
  const paths = { medium: `${base}-960.webp`, thumbnail: `${base}-480.webp` };
  const files =
    bucket === "plantation-public"
      ? { [paths.medium]: await realistic(960, 720), [paths.thumbnail]: await realistic(480, 360) }
      : { [paths.medium]: await picture(), [paths.thumbnail]: await picture() };
  const file = files[paths.medium]!;
  for (const [path, body] of Object.entries(files)) {
    const stored = await db.storage.from(bucket).upload(path, body, { contentType: "image/webp" });
    if (stored.error) throw new Error(`Photo de test impossible : ${stored.error.message}`);
  }

  const row = await db
    .from("plantation_photos")
    .insert({
      plantation_id: plantationId,
      storage_path: paths.medium,
      thumbnail_path: paths.thumbnail,
      medium_path: paths.medium,
      dominant_color: "#2e9e65",
      width: 960,
      height: 720,
      size_bytes: file.byteLength,
    })
    .select("id")
    .single();
  if (row.error) throw new Error(`Photo de test impossible : ${row.error.message}`);
  const linked = await db.from("plantations").update({ primary_photo_id: row.data.id }).eq("id", plantationId);
  if (linked.error) throw new Error(`Photo de test impossible : ${linked.error.message}`);
}

/** Un arbre posé en base pour cette personne, dans l'état voulu. Rend son identifiant. */
export async function plantFor(userId: string, fixture: TreeFixture = {}): Promise<string> {
  const db = trustedClient();
  const species = await db.from("tree_types").select("id").eq("slug", "mango").single();
  if (species.error) throw new Error(`Type d'arbre introuvable : ${species.error.message}`);

  const inserted = await db
    .from("plantations")
    .insert({
      client_id: randomUUID(),
      user_id: userId,
      tree_type_id: species.data.id,
      country_code: fixture.country ?? "SN",
      city: fixture.city ?? "Kafountine",
      message: fixture.message ?? null,
      latitude: 12.923456,
      longitude: -16.743219,
      location_source: "gps",
      planted_on: fixture.plantedOn ?? new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
      status: fixture.status ?? "pending",
      moderation_note: fixture.note ?? null,
      correction_requested_at: fixture.correction ? new Date().toISOString() : null,
      declared_at: fixture.declaredAt ?? new Date(Date.now() - (fixture.minutesAgo ?? 1) * 60_000).toISOString(),
    })
    .select("id")
    .single();
  if (inserted.error) throw new Error(`Arbre de test impossible : ${inserted.error.message}`);

  if (fixture.photo) await addPhoto(userId, inserted.data.id, fixture.photo === "public" ? "plantation-public" : "plantation-pending");
  return inserted.data.id;
}

export async function filesUnder(bucket: string, folder: string): Promise<string[]> {
  const storage = trustedClient().storage.from(bucket);
  const { data } = await storage.list(folder);
  const paths: string[] = [];
  for (const entry of data ?? []) {
    const path = `${folder}/${entry.name}`;
    if (entry.id) paths.push(path);
    else paths.push(...(await filesUnder(bucket, path)));
  }
  return paths;
}

/** Retire le compte, ses arbres et ses fichiers. Un test peut l'avoir déjà supprimé. */
export async function discard(account: Account) {
  const db = trustedClient();
  await db.from("plantations").delete().eq("user_id", account.id);
  for (const bucket of ["plantation-pending", "plantation-public", "avatars"]) {
    const paths = await filesUnder(bucket, account.id);
    if (paths.length > 0) await db.storage.from(bucket).remove(paths);
  }
  const found = await db.auth.admin.getUserById(account.id);
  if (found.data.user) await account.remove();
}
