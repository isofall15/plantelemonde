// Paramètres de la route de la galerie. Tout arrive en texte, par l'adresse.

import { z } from "zod";

import { galleryLimits } from "@/constants/gallery";
import { locales, previewLocales } from "@/i18n/locales";
import { sanitizeText } from "@/lib/security/sanitize";

import { mapFilterFields } from "./map";

const searchText = z
  .string()
  .max(400)
  .transform((value) => sanitizeText(value))
  .pipe(z.string().min(galleryLimits.searchMin).max(galleryLimits.searchMax));

/** Le curseur est un texte opaque : seule sa forme est vérifiée ici, son contenu par le service. */
const cursor = z
  .string()
  .max(200)
  .regex(/^[A-Za-z0-9_-]+$/);

export const galleryQuerySchema = z.strictObject({
  country: mapFilterFields.country,
  continent: mapFilterFields.continent,
  tree: mapFilterFields.tree,
  q: searchText.optional(),
  sort: z.enum(["new", "old"]).optional(),
  planter: z.uuid().optional(),
  cursor: cursor.optional(),
  locale: z.enum([...locales, ...previewLocales]),
});

export type GalleryQuery = z.output<typeof galleryQuerySchema>;

/** Numéro d'une page numérotée, tel que l'adresse l'écrit : de 2 à `maxPages`, sans zéro devant. */
export const galleryPageSchema = z
  .string()
  .regex(/^[1-9]\d?$/)
  .transform(Number)
  .pipe(z.number().min(2).max(galleryLimits.maxPages));

export const profileParamsSchema = z.strictObject({ id: z.uuid() });
