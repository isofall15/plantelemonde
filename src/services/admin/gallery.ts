import "server-only";

// Les photos des arbres publiés, et le choix de les montrer ou non. Masquer une photo ne retire ni
// l'arbre du compteur ni son point de la carte.

import { revalidateTag } from "next/cache";

import { cacheTags } from "@/constants/cache-tags";
import { adminLimits } from "@/constants/limits";
import { PUBLIC_BUCKET } from "@/constants/storage";
import type { Locale } from "@/i18n/locales";
import type { CurrentUser } from "@/lib/auth/current-user";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { afterCursor } from "@/services/plantations/cursor";
import { fromDatabase } from "@/services/plantations/errors";
import { namesFor } from "@/services/plantations/names";

import { assertStaff } from "./access";
import { pageOf, readCursor, type Page } from "./list";

export type GalleryEntry = {
  id: string;
  tree: string;
  country: string;
  city: string | null;
  declaredAt: string;
  hidden: boolean;
  photoUrl: string | null;
};

export async function listGalleryPhotos(
  viewer: CurrentUser,
  search: { etat: "visible" | "masquee"; suite?: string | undefined },
  locale: Locale,
): Promise<Page<GalleryEntry>> {
  assertStaff(viewer);
  const supabase = await createServerSupabase();
  let query = supabase
    .from("plantations")
    .select(
      "id, tree_type_id, other_tree_label, country_code, city, declared_at, photo_hidden_at, photo:plantation_photos!plantations_primary_photo_fk(thumbnail_path)",
    )
    .eq("status", "approved")
    .not("primary_photo_id", "is", null);
  query = search.etat === "masquee" ? query.not("photo_hidden_at", "is", null) : query.is("photo_hidden_at", null);
  const cursor = readCursor(search.suite);
  if (cursor) query = query.or(afterCursor("declared_at", cursor, false));

  const { data, error } = await query
    .order("declared_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(adminLimits.pageSize + 1);
  if (error) throw fromDatabase(error);

  const names = await namesFor(data, locale);
  const storage = createAdminSupabase().storage.from(PUBLIC_BUCKET);
  return pageOf(
    data,
    adminLimits.pageSize,
    (row) => [row.declared_at, row.id],
    (row) => ({
      id: row.id,
      tree: row.other_tree_label ?? names.trees.get(row.tree_type_id)?.name ?? "",
      country: names.countries.get(row.country_code)?.name ?? row.country_code,
      city: row.city,
      declaredAt: row.declared_at,
      hidden: row.photo_hidden_at !== null,
      photoUrl: row.photo ? storage.getPublicUrl(row.photo.thumbnail_path).data.publicUrl : null,
    }),
  );
}

export async function setPhotoVisibility(
  actor: CurrentUser,
  input: { id: string; hidden: boolean; reason: string },
  headers: Headers,
): Promise<void> {
  assertStaff(actor);
  let change = createAdminSupabase()
    .from("plantations")
    .update(
      input.hidden
        ? { photo_hidden_at: new Date().toISOString(), photo_hidden_by: actor.id }
        : { photo_hidden_at: null, photo_hidden_by: null },
    )
    .eq("id", input.id)
    .eq("status", "approved");
  // Dans la condition : deux décisions simultanées, une seule passe et une seule est inscrite.
  change = input.hidden ? change.is("photo_hidden_at", null) : change.not("photo_hidden_at", "is", null);
  const { data, error } = await change.select("id");
  if (error) throw fromDatabase(error);
  if (data.length === 0) throw new AppError("CONFLICT");

  revalidateTag(cacheTags.map, { expire: 0 });
  await recordAudit({
    action: input.hidden ? "gallery.hide" : "gallery.show",
    entity: "plantation",
    entityId: input.id,
    actorId: actor.id,
    headers,
    metadata: { reason: input.reason },
  });
}
