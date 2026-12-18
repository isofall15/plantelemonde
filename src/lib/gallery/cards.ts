// Les lignes que rend la base, transformées en cartes que l'écran affiche.

import { z } from "zod";

import { galleryLimits } from "@/constants/gallery";

import { cardPhoto } from "./images";
import { truncateText } from "./text";
import type { GalleryCard } from "./types";

const names = z.record(z.string(), z.string());

export const galleryRowSchema = z.object({
  id: z.uuid(),
  tree_type_id: z.number().int(),
  other_tree_label: z.string().nullable(),
  country_code: z.string(),
  city: z.string().nullable(),
  planted_on: z.iso.date(),
  message: z.string().nullable(),
  planter_id: z.uuid().nullable(),
  planter_first_name: z.string().nullable(),
  planter_last_name: z.string().nullable(),
  planter_avatar_path: z.string().nullable(),
  photo_thumbnail_path: z.string(),
  photo_medium_path: z.string(),
  // Vérifiée ici parce qu'elle finira dans une propriété de style.
  photo_dominant_color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/)
    .nullable(),
  photo_width: z.number().int().positive(),
  photo_height: z.number().int().positive(),
  tree_names: names,
  country_names: names,
});

export type GalleryRow = z.output<typeof galleryRowSchema>;

type Links = {
  photo: (path: string) => string;
  avatar: (path: string) => string;
};

/** Le nom dans la langue demandée, en français à défaut. */
function nameIn(all: Record<string, string>, locale: string): string {
  return all[locale] ?? all.fr ?? "";
}

/** « Prénom Nom », avec ce qui existe. */
export function fullName(first: string | null, last: string | null): string {
  return [first, last].filter(Boolean).join(" ");
}

export function toCard(row: GalleryRow, locale: string, links: Links): GalleryCard {
  const planterName = fullName(row.planter_first_name, row.planter_last_name);
  return {
    id: row.id,
    tree: row.other_tree_label ?? nameIn(row.tree_names, locale),
    country: nameIn(row.country_names, locale),
    city: row.city,
    plantedOn: row.planted_on,
    message: row.message ? truncateText(row.message, galleryLimits.messageChars) : null,
    planter: row.planter_id
      ? {
          id: row.planter_id,
          // Un compte sans nom reste un planteur : l'écran écrit alors « Un planteur ».
          name: planterName,
          avatar: row.planter_avatar_path ? links.avatar(row.planter_avatar_path) : null,
        }
      : null,
    photo: cardPhoto(
      {
        thumbnailPath: row.photo_thumbnail_path,
        mediumPath: row.photo_medium_path,
        width: row.photo_width,
        height: row.photo_height,
        color: row.photo_dominant_color,
      },
      links.photo,
    ),
  };
}
