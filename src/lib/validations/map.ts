// Paramètres des routes de la carte. Tout arrive en texte, par l'adresse.

import { z } from "zod";

import { continentCodes, mapLimits } from "@/constants/map";
import { locales, previewLocales } from "@/i18n/locales";
import type { Box } from "@/lib/map/types";
import { sanitizeText } from "@/lib/security/sanitize";

// Un nombre décimal écrit simplement : ni exposant, ni « NaN », ni « Infinity », ni espaces.
const coordinate = /^-?\d{1,3}(?:\.\d{1,9})?$/;

const bbox = z
  .string()
  .max(100)
  .transform((value, context): Box => {
    const parts = value.split(",");
    const [west = NaN, south = NaN, east = NaN, north = NaN] = parts.map(Number);
    const valid =
      parts.length === 4 &&
      parts.every((part) => coordinate.test(part)) &&
      west >= -180 &&
      east <= 180 &&
      west < east &&
      south >= -90 &&
      north <= 90 &&
      south < north;
    if (!valid) {
      context.addIssue({ code: "custom" });
      return z.NEVER;
    }
    return [west, south, east, north];
  });

/** Les filtres de la carte, tels que les écrivent l'adresse de la page et celle de l'API. */
export const mapFilterFields = {
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  continent: z.enum(continentCodes).optional(),
  tree: z
    .string()
    .regex(/^[1-9]\d{0,4}$/)
    .transform(Number)
    .pipe(z.number().max(32_767))
    .optional(),
  recent: z.literal("1").optional(),
};

export const mapViewQuerySchema = z
  .strictObject({
    bbox,
    zoom: z
      .string()
      .regex(/^1?\d$/)
      .transform(Number),
    ...mapFilterFields,
    saver: z.literal("1").optional(),
  })
  .refine(
    ({ bbox: [west, south, east, north], zoom }) => {
      const widest = (360 / 2 ** zoom) * mapLimits.maxSpanTiles;
      return east - west <= widest && north - south <= widest;
    },
    { path: ["bbox"] },
  );

export type MapViewQuery = z.output<typeof mapViewQuerySchema>;

export const mapTreeParamsSchema = z.strictObject({ id: z.uuid() });

const searchText = z
  .string()
  .max(400)
  .transform((value) => sanitizeText(value))
  .pipe(z.string().min(2).max(120));

export const citySearchQuerySchema = z.strictObject({ q: searchText });

export const placeSearchQuerySchema = z.strictObject({
  q: searchText,
  locale: z.enum([...locales, ...previewLocales]),
});
