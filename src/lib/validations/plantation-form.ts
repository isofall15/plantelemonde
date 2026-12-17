// Étapes de l'assistant « Planter un arbre » : ce qui doit être rempli pour passer à la suivante,
// et la traduction des champs vers ce que l'API attend. Un confort : le serveur revalide tout.

import type { Coordinates } from "@/lib/geolocation/plantation-checks";
import type { PlantationFields } from "@/lib/offline/draft";
import type { PlantationSubmission } from "@/lib/offline/submitter";

import { CITY_MAX_LENGTH, MESSAGE_MAX_LENGTH, OTHER_TREE_MAX_LENGTH, plantedOnBounds } from "./plantation";

export const stepIds = ["photo", "position", "tree", "place", "details", "summary"] as const;
export type StepId = (typeof stepIds)[number];

/** Le message d'une erreur est une clé de `plant.errors`, à traduire à l'affichage. */
export type FormErrorKey =
  | "photoRequired"
  | "photoTooHeavy"
  | "photoUnreadable"
  | "positionRequired"
  | "latitude"
  | "longitude"
  | "treeRequired"
  | "otherTreeRequired"
  | "countryRequired"
  | "tooLong"
  | "dateRequired"
  | "dateInFuture"
  | "dateTooOld";

export type FieldErrors = Partial<Record<keyof PlantationFields | "photo", FormErrorKey>>;

/** `AAAA-MM-JJ` à la date du téléphone, pas à celle de Greenwich. */
export function localDate(now: Date): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export function emptyFields(now: Date): PlantationFields {
  return {
    latitude: "",
    longitude: "",
    locationSource: "manual",
    accuracy: null,
    treeTypeId: null,
    treeName: "",
    treeIsOther: false,
    otherTreeLabel: "",
    countryCode: "",
    countryName: "",
    continentName: "",
    city: "",
    plantedOn: localDate(now),
    message: "",
  };
}

/** Une coordonnée écrite à la main : virgule ou point, tiret ou signe moins. `null` hors bornes. */
export function parseCoordinate(text: string, limit: 90 | 180): number | null {
  // Les marques de sens d'écriture sont invisibles, et l'arabe en met une devant le signe moins.
  const normalized = text
    .replace(/\p{Bidi_Control}/gu, "")
    .trim()
    .replace(/[−–]/g, "-")
    .replace(",", ".");
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;

  const value = Number(normalized);
  return Math.abs(value) <= limit ? value : null;
}

/** Une coordonnée du GPS, telle qu'elle s'écrit dans le champ : « 12,9234 » en français. */
export function formatCoordinate(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 6, numberingSystem: "latn" }).format(
    value,
  );
}

// En caractères, comme `char_length` en base : un emoji vaut un.
const length = (text: string) => [...text.trim()].length;

function positionErrors({ latitude, longitude }: PlantationFields): FieldErrors {
  if (!latitude.trim() && !longitude.trim()) return { latitude: "positionRequired" };
  return {
    ...(parseCoordinate(latitude, 90) === null ? { latitude: "latitude" as const } : {}),
    ...(parseCoordinate(longitude, 180) === null ? { longitude: "longitude" as const } : {}),
  };
}

function treeErrors({ treeTypeId, treeIsOther, otherTreeLabel }: PlantationFields): FieldErrors {
  if (!treeIsOther) return treeTypeId === null ? { treeTypeId: "treeRequired" } : {};
  if (length(otherTreeLabel) === 0) return { otherTreeLabel: "otherTreeRequired" };
  return length(otherTreeLabel) > OTHER_TREE_MAX_LENGTH ? { otherTreeLabel: "tooLong" } : {};
}

function placeErrors({ countryCode, city }: PlantationFields): FieldErrors {
  return {
    ...(/^[A-Z]{2}$/.test(countryCode) ? {} : { countryCode: "countryRequired" as const }),
    ...(length(city) > CITY_MAX_LENGTH ? { city: "tooLong" as const } : {}),
  };
}

function dateError(plantedOn: string, now: Date, declared: string | undefined): FormErrorKey | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(plantedOn)) return "dateRequired";
  const { min, max } = plantedOnBounds(now);
  if (plantedOn > max) return "dateInFuture";
  return plantedOn < min && plantedOn !== declared ? "dateTooOld" : null;
}

function detailsErrors({ plantedOn, message }: PlantationFields, now: Date, declared: string | undefined): FieldErrors {
  const date = dateError(plantedOn, now, declared);
  return {
    ...(date ? { plantedOn: date } : {}),
    ...(length(message) > MESSAGE_MAX_LENGTH ? { message: "tooLong" as const } : {}),
  };
}

/**
 * Ce qui empêche de quitter cette étape. Vide : on peut continuer. `declared` est la date d'un
 * arbre qu'on corrige : elle a été acceptée le jour de la déclaration, elle le reste.
 */
export function validateStep(
  step: StepId,
  fields: PlantationFields,
  hasPhoto: boolean,
  now: Date,
  declared?: string,
): FieldErrors {
  switch (step) {
    case "photo":
      return hasPhoto ? {} : { photo: "photoRequired" };
    case "position":
      return positionErrors(fields);
    case "tree":
      return treeErrors(fields);
    case "place":
      return placeErrors(fields);
    case "details":
      return detailsErrors(fields, now, declared);
    case "summary":
      return {};
  }
}

/** La première étape qui n'est pas en ordre, avec ses erreurs, ou `null` si tout est prêt. */
export function firstInvalidStep(
  fields: PlantationFields,
  hasPhoto: boolean,
  now: Date,
  declared?: string,
): { step: StepId; errors: FieldErrors } | null {
  for (const step of stepIds) {
    const errors = validateStep(step, fields, hasPhoto, now, declared);
    if (Object.keys(errors).length > 0) return { step, errors };
  }
  return null;
}

const serverFields: Partial<Record<string, StepId>> = {
  photo: "photo",
  latitude: "position",
  longitude: "position",
  location_source: "position",
  accuracy_m: "position",
  tree_type_id: "tree",
  other_tree_label: "tree",
  country_code: "place",
  city: "place",
  planted_on: "details",
  message: "details",
};

/** L'étape à rouvrir quand le serveur refuse ces champs (`body.city`…). */
export function stepForServerFields(fields: readonly string[]): StepId {
  for (const field of fields) {
    const step = serverFields[field.replace(/^body\./, "").split(".", 1)[0] ?? ""];
    if (step) return step;
  }
  return "summary";
}

/** Le corps de la déclaration, à partir de champs déjà validés. */
export function toSubmissionData(
  fields: PlantationFields,
  photoLocation: Coordinates | null,
): PlantationSubmission["data"] {
  const gps = fields.locationSource === "gps";
  return {
    ...(fields.treeTypeId === null ? {} : { tree_type_id: fields.treeTypeId }),
    ...(fields.treeIsOther ? { other_tree_label: fields.otherTreeLabel.trim() } : {}),
    country_code: fields.countryCode,
    city: fields.city.trim() || null,
    latitude: parseCoordinate(fields.latitude, 90) ?? Number.NaN,
    longitude: parseCoordinate(fields.longitude, 180) ?? Number.NaN,
    location_source: fields.locationSource,
    accuracy_m: gps ? fields.accuracy : null,
    planted_on: fields.plantedOn,
    message: fields.message.trim() || null,
    ...(photoLocation ? { photo_location: photoLocation } : {}),
  };
}
