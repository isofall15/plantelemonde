import "server-only";

// La fiche publique d'un arbre : clé anonyme, sans session, lue dans la vue `public_plantations`
// qui ne montre que les arbres approuvés, à la position arrondie.

import { unstable_cache } from "next/cache";
import { z } from "zod";

import { cacheTags } from "@/constants/cache-tags";
import { AVATAR_BUCKET, PUBLIC_BUCKET } from "@/constants/storage";
import type { Locale } from "@/i18n/locales";
import { galleryRowSchema, toCard, type GalleryRow } from "@/lib/gallery/cards";
import type { GalleryCard } from "@/lib/gallery/types";
import { AppError } from "@/lib/security/errors";
import { createPublicSupabase } from "@/lib/supabase/public";
import { readSocialCounts } from "@/services/social/counts";

import { GALLERY_REVALIDATE_SECONDS, orNullWhileBuilding } from "./read";

const TIMEOUT_MS = 10_000;

const columns =
  "id, tree_type_id, other_tree_label, country_code, city, planted_on, message, planter_id, " +
  "planter_first_name, planter_last_name, planter_avatar_path, photo_thumbnail_path, photo_medium_path, " +
  "photo_dominant_color, photo_width, photo_height";

const names = z.object({ names: z.record(z.string(), z.string()) });

async function readRow(id: string): Promise<GalleryRow | null> {
  const supabase = createPublicSupabase();
  const { data, error } = await supabase
    .from("public_plantations")
    .select(columns)
    .eq("id", id)
    .limit(1)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
    .maybeSingle<Record<string, unknown> & { tree_type_id: number; country_code: string; photo_thumbnail_path: string | null }>();
  if (error) throw new AppError("INTERNAL", { cause: error });
  // Sans photo montrable, l'arbre n'est pas dans la galerie : il n'a pas de fiche non plus.
  if (!data?.photo_thumbnail_path) return null;

  const [tree, country] = await Promise.all([
    supabase.from("tree_types").select("names").eq("id", data.tree_type_id).limit(1).maybeSingle(),
    supabase.from("countries").select("names").eq("code", data.country_code).limit(1).maybeSingle(),
  ]);
  if (tree.error || country.error) throw new AppError("INTERNAL", { cause: tree.error ?? country.error });

  const result = galleryRowSchema.safeParse({
    ...data,
    tree_names: names.parse(tree.data).names,
    country_names: names.parse(country.data).names,
  });
  if (!result.success) throw new AppError("INTERNAL", { cause: result.error });
  return result.data;
}

const readCachedRow = unstable_cache(readRow, ["gallery:tree"], {
  tags: [cacheTags.map],
  revalidate: GALLERY_REVALIDATE_SECONDS,
});

/**
 * La fiche d'un arbre publié, message entier compris, ou `null` : arbre inconnu, pas publié, ou
 * planteur suspendu. Aussi `null` si la base était injoignable pendant le build.
 */
export async function getPublicTree(id: string, locale: Locale): Promise<GalleryCard | null> {
  const row = await orNullWhileBuilding(() => readCachedRow(id));
  if (!row) return null;

  const storage = createPublicSupabase().storage;
  const card = toCard(row, locale, {
    photo: (path) => storage.from(PUBLIC_BUCKET).getPublicUrl(path).data.publicUrl,
    avatar: (path) => storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl,
  });
  const social = (await readSocialCounts([id])).get(id);
  return { ...card, message: row.message, ...(social ? { social } : {}) };
}
