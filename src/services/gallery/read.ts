import "server-only";

// Lecture publique de la galerie : clé anonyme, sans session. Ne sort d'ici que ce que la base
// accepte de montrer à un visiteur : les arbres approuvés qui ont une photo publiable, et leur
// planteur tant que son compte est actif.

import { unstable_cache } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";

import { cacheTags } from "@/constants/cache-tags";
import { galleryLimits } from "@/constants/gallery";
import { AVATAR_BUCKET, PUBLIC_BUCKET } from "@/constants/storage";
import type { Locale } from "@/i18n/locales";
import { galleryRowSchema, toCard } from "@/lib/gallery/cards";
import { decodeCursor, encodeCursor } from "@/lib/gallery/cursor";
import type { GalleryCard, GalleryPage } from "@/lib/gallery/types";
import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import { createPublicSupabase } from "@/lib/supabase/public";
import type { GalleryQuery } from "@/lib/validations/gallery";
import { readSocialCounts } from "@/services/social/counts";

const TIMEOUT_MS = 10_000;

/** Code de PostgreSQL pour « valeur de paramètre invalide », levé par `gallery_page`. */
const INVALID_PARAMETER = "22023";

/**
 * Ce que le CDN peut garder de chaque réponse, en secondes. Court : un arbre retiré ou un compte
 * suspendu doit quitter la galerie en quelques minutes.
 */
export const galleryCache = { seconds: 60, staleSeconds: 120 };

/** Secondes avant qu'une page préparée à l'avance soit relue en base. */
export const GALLERY_REVALIDATE_SECONDS = 60;

const resultSchema = z.object({ items: z.array(galleryRowSchema), more: z.boolean() });

export type GalleryFilters = Pick<GalleryQuery, "country" | "continent" | "tree" | "q" | "sort" | "planter">;

type Position = { cursor: string } | { skip: number } | Record<string, never>;

/** Les adresses publiques des images d'une carte : un seul client pour toutes les cartes d'une page. */
function cardLinks() {
  const storage = createPublicSupabase().storage;
  return {
    photo: (path: string) => storage.from(PUBLIC_BUCKET).getPublicUrl(path).data.publicUrl,
    avatar: (path: string) => storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl,
  };
}

/**
 * Ajoute aux cartes leurs compteurs, en une seule lecture de la table tenue par déclencheurs :
 * rien n'est compté à la volée.
 */
async function withSocial(cards: GalleryCard[]): Promise<GalleryCard[]> {
  const counts = await readSocialCounts(cards.map((card) => card.id));
  return cards.map((card) => {
    const social = counts.get(card.id);
    return social ? { ...card, social } : card;
  });
}

/** Une page, en cartes. Le curseur ou `skip`, jamais les deux : la base refuse de les combiner. */
export async function readGalleryPage(
  locale: Locale,
  filters: GalleryFilters,
  position: Position = {},
): Promise<GalleryPage> {
  const cursor = "cursor" in position ? decodeCursor(position.cursor) : null;
  if ("cursor" in position && !cursor) throw new AppError("VALIDATION_FAILED", { fields: ["query.cursor"] });

  const { data, error } = await createPublicSupabase()
    .rpc("gallery_page", {
      // Sans les clés vides : `undefined` disparaît du JSON, et la base ne voit que des filtres posés.
      filters: { ...filters },
      page_size: galleryLimits.pageSize,
      ...(cursor ? { after_date: cursor[0], after_id: cursor[1] } : {}),
      ...("skip" in position ? { skip: position.skip } : {}),
    })
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) {
    if (error.code === INVALID_PARAMETER) throw new AppError("VALIDATION_FAILED", { fields: ["query"] });
    throw new AppError("INTERNAL", { cause: error });
  }

  const result = resultSchema.safeParse(data);
  if (!result.success) throw new AppError("INTERNAL", { cause: result.error });

  const links = cardLinks();
  const items = result.data.items.map((row) => toCard(row, locale, links));
  const last = result.data.items.at(-1);
  return {
    items: await withSocial(items),
    nextCursor: result.data.more && last ? encodeCursor([last.planted_on, last.id]) : null,
  };
}

// Les pages préparées à l'avance (galerie, pages numérotées, profils) relisent la base une fois par
// minute, et dès qu'un arbre est approuvé, retiré ou qu'un compte est suspendu : tous revalident
// l'étiquette de la carte, qui couvre aussi la galerie.
const cache = { tags: [cacheTags.map], revalidate: GALLERY_REVALIDATE_SECONDS };

const readCachedPage = unstable_cache(
  (locale: Locale, filters: GalleryFilters, skip: number) => readGalleryPage(locale, filters, { skip }),
  ["gallery:page"],
  cache,
);

/**
 * Pendant le build, une base injoignable ne doit pas empêcher de publier le site : la page sort
 * sans arbres, et le dit. Ensuite l'erreur remonte, pour que Next.js continue de servir la dernière
 * page réussie au lieu de la remplacer par une page vide.
 */
export async function orNullWhileBuilding<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (error) {
    unstable_rethrow(error);
    if (process.env.NEXT_PHASE !== "phase-production-build") throw error;
    logger.error("gallery.unavailable_at_build", { error });
    return null;
  }
}

/** La page `page` (à partir de 1) de la galerie, ou `null` si la base était injoignable au build. */
export function getGalleryPage(locale: Locale, page: number, filters: GalleryFilters = {}): Promise<GalleryPage | null> {
  return orNullWhileBuilding(() => readCachedPage(locale, filters, (page - 1) * galleryLimits.pageSize));
}

/** Combien d'arbres l'accueil montre. */
export const LATEST_PLANTATIONS = 6;

async function readLatest(locale: Locale): Promise<GalleryCard[]> {
  const { data, error } = await createPublicSupabase()
    .rpc("latest_plantations", { how_many: LATEST_PLANTATIONS })
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw new AppError("INTERNAL", { cause: error });
  const result = z.array(galleryRowSchema).safeParse(data);
  if (!result.success) throw new AppError("INTERNAL", { cause: result.error });

  const links = cardLinks();
  return withSocial(result.data.map((row) => toCard(row, locale, links)));
}

const readCachedLatest = unstable_cache(readLatest, ["gallery:latest"], cache);

/** Les derniers arbres approuvés, ou `null` si la base était injoignable au build. */
export function getLatestPlantations(locale: Locale): Promise<GalleryCard[] | null> {
  return orNullWhileBuilding(() => readCachedLatest(locale));
}
