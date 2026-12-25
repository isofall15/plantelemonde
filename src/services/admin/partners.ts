import "server-only";

// Les partenaires : ajout, modification, désactivation, ordre et logo. Jamais de suppression : un
// partenaire désactivé disparaît des pages publiques.

import { randomUUID } from "node:crypto";

import { revalidateTag } from "next/cache";

import { cacheTags } from "@/constants/cache-tags";
import { PARTNER_LOGO_BUCKET } from "@/constants/storage";
import type { CurrentUser } from "@/lib/auth/current-user";
import { processLogo } from "@/lib/images/process";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createPublicSupabase } from "@/lib/supabase/public";
import { createServerSupabase } from "@/lib/supabase/server";
import type { PartnerInput } from "@/lib/validations/admin-tools";
import { fromDatabase } from "@/services/plantations/errors";

import { assertAdmin } from "./access";

export type AdminPartner = PartnerInput & { id: string; logo: string | null };

const refresh = () => revalidateTag(cacheTags.partners, { expire: 0 });

export async function listPartnersForAdmin(viewer: CurrentUser): Promise<AdminPartner[]> {
  assertAdmin(viewer);
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("partners")
    .select("id, name, descriptions, category, logo_path, website, position, active")
    .order("category")
    .order("position")
    .order("name")
    .limit(200);
  if (error) throw fromDatabase(error);
  const storage = createPublicSupabase().storage.from(PARTNER_LOGO_BUCKET);
  return data.map((row) => {
    const descriptions = row.descriptions as Record<string, string | undefined>;
    return {
      id: row.id,
      name: row.name,
      descriptionFr: descriptions.fr ?? "",
      descriptionEn: descriptions.en ?? "",
      category: row.category,
      website: row.website ?? "",
      position: row.position,
      active: row.active,
      logo: row.logo_path ? storage.getPublicUrl(row.logo_path).data.publicUrl : null,
    };
  });
}

export async function savePartner(actor: CurrentUser, input: PartnerInput, headers: Headers): Promise<string> {
  assertAdmin(actor);
  const row = {
    name: input.name,
    descriptions: input.descriptionEn
      ? { fr: input.descriptionFr, en: input.descriptionEn }
      : { fr: input.descriptionFr },
    category: input.category,
    website: input.website || null,
    position: input.position,
    active: input.active,
  };
  const table = createAdminSupabase().from("partners");
  const { data, error } = input.id
    ? await table.update(row).eq("id", input.id).select("id")
    : await table.insert(row).select("id");
  if (error) throw fromDatabase(error);
  const saved = data[0];
  if (!saved) throw new AppError("NOT_FOUND");
  refresh();
  await recordAudit({
    action: input.id ? "partner.update" : "partner.create",
    entity: "partner",
    entityId: saved.id,
    actorId: actor.id,
    headers,
    metadata: { active: input.active },
  });
  return saved.id;
}

async function removeFile(path: string): Promise<void> {
  const { error } = await createAdminSupabase().storage.from(PARTNER_LOGO_BUCKET).remove([path]);
  // Un fichier resté là n'est montré nulle part.
  if (error) logger.warn("partner.logo_not_removed", { error });
}

/** Remplace le logo : contrôlé, ré-encodé sans métadonnées, puis déposé par le serveur. */
export async function savePartnerLogo(actor: CurrentUser, id: string, bytes: Uint8Array, headers: Headers) {
  assertAdmin(actor);
  const admin = createAdminSupabase();
  const found = await admin.from("partners").select("logo_path").eq("id", id).maybeSingle();
  if (found.error) throw fromDatabase(found.error);
  if (!found.data) throw new AppError("NOT_FOUND");

  const image = await processLogo(bytes);
  const path = `${id}-${randomUUID()}.webp`;
  const stored = await admin.storage
    .from(PARTNER_LOGO_BUCKET)
    .upload(path, image, { contentType: "image/webp", cacheControl: "31536000" });
  if (stored.error) throw new AppError("SERVICE_UNAVAILABLE", { message: "dépôt du logo impossible", cause: stored.error });

  const written = await admin.from("partners").update({ logo_path: path }).eq("id", id);
  if (written.error) {
    await removeFile(path);
    throw fromDatabase(written.error);
  }
  if (found.data.logo_path) await removeFile(found.data.logo_path);
  refresh();
  await recordAudit({ action: "partner.logo", entity: "partner", entityId: id, actorId: actor.id, headers });
}
