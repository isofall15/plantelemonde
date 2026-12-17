// Schémas du profil et du compte, partagés par le navigateur et le serveur. Le navigateur s'en sert
// pour répondre tout de suite, le serveur revalide toujours.
//
// Le message d'une erreur est une clé de traduction, sous `auth.validation`.

import { z } from "zod";

import { locales } from "@/i18n/locales";
import { sanitizeText } from "@/lib/security/sanitize";

import { knownPassword, personName, type ValidationKey } from "./auth";
import { CITY_MAX_LENGTH } from "./plantation";

export const BIO_MAX_LENGTH = 500;

const message = (key: ValidationKey) => key;

/** Texte facultatif, compté en caractères comme `char_length` en base, une fois nettoyé. */
function optionalText(max: number, multiline = false) {
  return z.string().superRefine((value, context) => {
    if ([...sanitizeText(value, { multiline })].length > max) {
      context.addIssue({ code: "custom", message: message("nameTooLong") });
    }
  });
}

const city = optionalText(CITY_MAX_LENGTH);
const bio = optionalText(BIO_MAX_LENGTH, true);
/** Code du pays, ou chaîne vide : ne pas le dire est permis. */
const countryCode = z.string().regex(/^(?:[A-Z]{2})?$/, message("required"));
const locale = z.enum(locales);

/**
 * Ce qu'une personne peut changer de son profil, et rien d'autre : ni statut, ni rôle, ni compteur.
 * Une clé en trop est ignorée.
 */
const profileFields = { firstName: personName, lastName: personName, countryCode, city, bio, locale };

export const profileFormSchema = z.object(profileFields);

const orNull = (value: string) => value || null;

export const updateProfileRequestSchema = z.object({
  ...profileFields,
  firstName: personName.transform((value) => sanitizeText(value)),
  lastName: personName.transform((value) => sanitizeText(value)),
  countryCode: countryCode.transform(orNull),
  city: city.transform((value) => orNull(sanitizeText(value))),
  bio: bio.transform((value) => orNull(sanitizeText(value, { multiline: true }))),
});

export const deleteAccountFormSchema = z.object({ password: knownPassword });

export const deleteAccountRequestSchema = z.object({ password: knownPassword, locale });

/** Partie `data` de l'envoi d'une photo de profil : elle ne porte aucun champ. */
export const avatarFieldsSchema = z.strictObject({});

export type ProfileFormValues = z.input<typeof profileFormSchema>;
export type UpdateProfileRequest = z.output<typeof updateProfileRequestSchema>;
