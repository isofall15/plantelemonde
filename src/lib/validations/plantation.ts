// Schémas de la déclaration d'une plantation, partagés par le navigateur et le serveur. Le
// navigateur s'en sert pour répondre tout de suite, le serveur revalide toujours.
//
// Le message d'une erreur est une clé de `PlantationValidationKey`, à traduire à l'affichage.
// Les longueurs se comptent en caractères, comme `char_length` en base : un emoji vaut un.

import { z } from "zod";

import { locales, previewLocales } from "@/i18n/locales";
import { sanitizeText } from "@/lib/security/sanitize";
import type { Database } from "@/types/supabase";

export type PlantationStatus = Database["public"]["Enums"]["plantation_status"];

export const plantationStatuses = [
  "pending",
  "approved",
  "rejected",
  "flagged",
] as const satisfies readonly PlantationStatus[];

export const CITY_MAX_LENGTH = 120;
export const OTHER_TREE_MAX_LENGTH = 80;
export const MESSAGE_MAX_LENGTH = 500;
export const MODERATION_NOTE_MAX_LENGTH = 1000;

export type PlantationValidationKey =
  | "required"
  | "invalid"
  | "tooLong"
  | "otherTreeRequired"
  | "dateInFuture"
  | "dateTooOld";

const message = (key: PlantationValidationKey) => key;

function requiredText(max: number, multiline = false) {
  return z.string(message("invalid")).transform((value, context) => {
    const clean = sanitizeText(value, { multiline });
    const length = [...clean].length;
    if (length === 0) context.addIssue({ code: "custom", message: message("required") });
    else if (length > max) context.addIssue({ code: "custom", message: message("tooLong") });
    return clean;
  });
}

/** Texte facultatif : `null` s'il ne reste rien une fois nettoyé. */
function optionalText(max: number, multiline = false) {
  return z
    .string(message("invalid"))
    .transform((value, context) => {
      const clean = sanitizeText(value, { multiline });
      if ([...clean].length > max) context.addIssue({ code: "custom", message: message("tooLong") });
      return clean === "" ? null : clean;
    })
    .nullable();
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const dateOf = (time: number) => new Date(time).toISOString().slice(0, 10);

/**
 * Première et dernière dates de plantation acceptées à cet instant, comme les contraintes de la
 * base : « aujourd'hui » va d'UTC−12 à UTC+14, pour ne refuser la date du jour à personne.
 */
export function plantedOnBounds(now: Date): { min: string; max: string } {
  return {
    min: dateOf(now.getTime() - 12 * HOUR - 365 * DAY),
    max: dateOf(now.getTime() + 14 * HOUR),
  };
}

const notInFuture = z.iso.date(message("invalid")).superRefine((value, context) => {
  if (value > plantedOnBounds(new Date()).max) {
    context.addIssue({ code: "custom", message: message("dateInFuture") });
  }
});

const newPlantingDate = notInFuture.superRefine((value, context) => {
  if (value < plantedOnBounds(new Date()).min) {
    context.addIssue({ code: "custom", message: message("dateTooOld") });
  }
});

const coordinates = {
  latitude: z.number(message("invalid")).min(-90, message("invalid")).max(90, message("invalid")),
  longitude: z.number(message("invalid")).min(-180, message("invalid")).max(180, message("invalid")),
};

/**
 * Position lue dans la photo par le navigateur, avant la compression qui l'efface. Elle ne sert
 * qu'au contrôle de cohérence : elle n'est pas enregistrée.
 */
const photoLocation = z.strictObject(coordinates);

const fields = {
  tree_type_id: z.int(message("invalid")).min(1, message("invalid")).max(32_767, message("invalid")),
  other_tree_label: requiredText(OTHER_TREE_MAX_LENGTH),
  country_code: z.string(message("invalid")).regex(/^[A-Z]{2}$/, message("invalid")),
  city: optionalText(CITY_MAX_LENGTH),
  ...coordinates,
  location_source: z.enum(["gps", "manual"], message("invalid")),
  accuracy_m: z.number(message("invalid")).min(0, message("invalid")).max(100_000, message("invalid")).nullable(),
  message: optionalText(MESSAGE_MAX_LENGTH, true),
};

/**
 * Déclaration d'un arbre. Le type est donné par `tree_type_id` ; pour « Autre », `other_tree_label`
 * suffit. Un champ inconnu est refusé : ni le planteur, ni le statut ne se choisissent ici.
 */
export const createPlantationSchema = z
  .strictObject({
    /** Tiré par le navigateur avant le premier envoi, et gardé pour toutes les tentatives. */
    client_id: z.uuidv4(message("invalid")),
    tree_type_id: fields.tree_type_id.optional(),
    other_tree_label: fields.other_tree_label.optional(),
    country_code: fields.country_code,
    city: fields.city.optional(),
    latitude: fields.latitude,
    longitude: fields.longitude,
    location_source: fields.location_source,
    accuracy_m: fields.accuracy_m.optional(),
    planted_on: newPlantingDate,
    message: fields.message.optional(),
    photo_location: photoLocation.optional(),
  })
  .refine((value) => value.tree_type_id !== undefined || value.other_tree_label !== undefined, {
    path: ["other_tree_label"],
    message: message("otherTreeRequired"),
  });

/**
 * Modification d'une déclaration : seuls les champs présents changent. L'ancienneté de la date
 * se juge par rapport au jour de la déclaration, que seule la base connaît.
 */
export const updatePlantationSchema = z
  .strictObject({
    tree_type_id: fields.tree_type_id.optional(),
    other_tree_label: fields.other_tree_label.optional(),
    country_code: fields.country_code.optional(),
    city: fields.city.optional(),
    latitude: fields.latitude.optional(),
    longitude: fields.longitude.optional(),
    location_source: fields.location_source.optional(),
    accuracy_m: fields.accuracy_m.optional(),
    planted_on: notInFuture.optional(),
    message: fields.message.optional(),
    /** Accompagne une nouvelle photo. */
    photo_location: photoLocation.optional(),
  })
  .refine((value) => (value.latitude === undefined) === (value.longitude === undefined), {
    path: ["longitude"],
    message: message("required"),
  });

/** Listes proposées par le formulaire, dans la langue de la page. */
export const referenceQuerySchema = z.strictObject({
  locale: z.enum([...locales, ...previewLocales], message("invalid")),
});

export const pointSchema = z.strictObject({ latitude: fields.latitude, longitude: fields.longitude });

export const listPlantationsQuerySchema = z.strictObject({
  status: z.enum(plantationStatuses, message("invalid")).optional(),
  cursor: z.string().max(300, message("invalid")).optional(),
});

export const plantationParamsSchema = z.object({ id: z.uuid(message("invalid")) });

/** `seen_at` : le `updated_at` de la déclaration telle que la personne qui modère l'a vue. */
const seenAt = z.iso.datetime({ offset: true, message: message("invalid") });
const note = requiredText(MODERATION_NOTE_MAX_LENGTH, true);

export const moderationSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("approve"), seen_at: seenAt }),
  z.strictObject({ action: z.literal("reject"), seen_at: seenAt, reason: note }),
  z.strictObject({ action: z.literal("request_correction"), seen_at: seenAt, message: note }),
  z.strictObject({ action: z.literal("flag"), seen_at: seenAt, reason: note.optional() }),
]);

export type CreatePlantationInput = z.output<typeof createPlantationSchema>;
export type UpdatePlantationInput = z.output<typeof updatePlantationSchema>;
export type ListPlantationsQuery = z.output<typeof listPlantationsQuerySchema>;
export type ModerationInput = z.output<typeof moderationSchema>;
