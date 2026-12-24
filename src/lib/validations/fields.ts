// Champs communs aux formulaires de la marketplace. Le message d'une erreur est une clé de
// traduction, propre à chaque formulaire.

import { z } from "zod";

import { sanitizeText } from "@/lib/security/sanitize";

/** Texte obligatoire, compté en caractères comme `char_length` en base, une fois nettoyé. */
export function text(min: number, max: number, multiline = false) {
  return z
    .string("required")
    .transform((value) => sanitizeText(value, { multiline }))
    .superRefine((value, context) => {
      const length = [...value].length;
      if (length === 0) context.addIssue({ code: "custom", message: "required" });
      else if (length < min) context.addIssue({ code: "custom", message: "tooShort" });
      else if (length > max) context.addIssue({ code: "custom", message: "tooLong" });
    });
}

/** Une ville sans lettre ni chiffre ne désigne aucune localité. */
export const cityField = (max: number) =>
  text(1, max).refine((value) => value === "" || /[\p{L}\p{N}]/u.test(value), "required");

export const countryCodeField = z.string().regex(/^[A-Z]{2}$/, "required");

export const dialCodeField = z.string().regex(/^\+\d{1,3}$/, "required");

/** Le numéro sans l'indicatif. Espaces, points, tirets et parenthèses sont admis à la saisie. */
export const localNumberField = z.string("required").superRefine((value, context) => {
  if (value.trim() === "") context.addIssue({ code: "custom", message: "required" });
  else if (!/^\d{4,14}$/.test(value.replace(/[\s.\-()]/g, ""))) {
    context.addIssue({ code: "custom", message: "phoneInvalid" });
  }
});
