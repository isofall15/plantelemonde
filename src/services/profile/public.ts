import "server-only";

// Le profil public d'un planteur, lu dans la vue `public_profiles` : clé anonyme, sans session. La
// vue ne contient que les comptes actifs qui ont au moins un arbre approuvé, et que les colonnes que
// la personne accepte de montrer. Ni e-mail, ni rôle, ni langue, ni état du compte.

import { unstable_cache } from "next/cache";
import { z } from "zod";

import { cacheTags } from "@/constants/cache-tags";
import { AVATAR_BUCKET } from "@/constants/storage";
import type { Locale } from "@/i18n/locales";
import { fullName } from "@/lib/gallery/cards";
import type { FeaturedPlanter, PublicProfile } from "@/lib/gallery/types";
import { AppError } from "@/lib/security/errors";
import { createPublicSupabase } from "@/lib/supabase/public";

import { GALLERY_REVALIDATE_SECONDS, orNullWhileBuilding } from "@/services/gallery/read";

const TIMEOUT_MS = 10_000;

const rowSchema = z.object({
  id: z.uuid(),
  first_name: z.string().nullable(),
  last_name: z.string().nullable(),
  country_code: z.string().nullable(),
  city: z.string().nullable(),
  bio: z.string().nullable(),
  avatar_path: z.string().nullable(),
  approved_trees_count: z.number().int().nonnegative(),
  created_at: z.iso.datetime({ offset: true }),
});

const columns = "id, first_name, last_name, country_code, city, bio, avatar_path, approved_trees_count, created_at";

/** Le nom d'un pays dans la langue de la page, d'après son code ISO. */
function countryName(code: string, locale: Locale): string {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
  } catch {
    // Un code que `Intl` ne sait pas lire s'affiche tel quel : la page ne tombe pas pour un nom de pays.
    return code;
  }
}

async function readProfile(id: string): Promise<z.output<typeof rowSchema> | null> {
  const { data, error } = await createPublicSupabase()
    .from("public_profiles")
    .select(columns)
    .eq("id", id)
    .limit(1)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
    .maybeSingle();
  if (error) throw new AppError("INTERNAL", { cause: error });
  if (!data) return null;

  const result = rowSchema.safeParse(data);
  if (!result.success) throw new AppError("INTERNAL", { cause: result.error });
  return result.data;
}

/** L'adresse publique d'une photo de profil, ou `null`. */
const avatarUrl = (path: string | null) =>
  path ? createPublicSupabase().storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl : null;

const readCachedProfile = unstable_cache(readProfile, ["profile:public"], {
  tags: [cacheTags.map],
  revalidate: GALLERY_REVALIDATE_SECONDS,
});

/**
 * Le profil public de cette personne, ou `null` : compte inconnu, suspendu, supprimé, ou sans arbre
 * approuvé. Les quatre cas se ressemblent exactement, pour qu'on ne devine pas lequel c'est.
 * Aussi `null` si la base était injoignable pendant le build.
 */
export async function getPublicProfile(id: string, locale: Locale): Promise<PublicProfile | null> {
  const row = await orNullWhileBuilding(() => readCachedProfile(id));
  if (!row) return null;

  return {
    id: row.id,
    name: fullName(row.first_name, row.last_name),
    avatar: avatarUrl(row.avatar_path),
    country: row.country_code ? countryName(row.country_code, locale) : null,
    city: row.city,
    bio: row.bio,
    joinedOn: row.created_at.slice(0, 10),
    trees: row.approved_trees_count,
  };
}

/** Combien de planteurs l'accueil montre. */
export const FEATURED_PLANTERS = 12;

const featuredSchema = z.array(
  z.object({
    id: z.uuid(),
    first_name: z.string().nullable(),
    last_name: z.string().nullable(),
    avatar_path: z.string().nullable(),
    trees: z.number().int().positive(),
  }),
);

async function readFeatured(): Promise<z.output<typeof featuredSchema>> {
  const { data, error } = await createPublicSupabase()
    .rpc("featured_planters", { how_many: FEATURED_PLANTERS })
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw new AppError("INTERNAL", { cause: error });
  const result = featuredSchema.safeParse(data);
  if (!result.success) throw new AppError("INTERNAL", { cause: result.error });
  return result.data;
}

const readCachedFeatured = unstable_cache(readFeatured, ["profile:featured"], {
  tags: [cacheTags.map],
  revalidate: GALLERY_REVALIDATE_SECONDS,
});

/** Les planteurs de l'accueil, ou `null` si la base était injoignable au build. */
export async function getFeaturedPlanters(): Promise<FeaturedPlanter[] | null> {
  const rows = await orNullWhileBuilding(readCachedFeatured);
  return (
    rows?.map((row) => ({
      id: row.id,
      name: fullName(row.first_name, row.last_name),
      avatar: avatarUrl(row.avatar_path),
      trees: row.trees,
    })) ?? null
  );
}
