// Schéma du formulaire de contact, partagé par le navigateur et le serveur. Le navigateur s'en sert
// pour répondre tout de suite, le serveur revalide et nettoie toujours.
//
// Le message d'une erreur est une clé de traduction, sous `contact.validation`.

import { z } from "zod";

import { contactLimits } from "@/constants/contact";
import { sanitizeText } from "@/lib/security/sanitize";

import { emailAddress } from "./auth";

export type ContactValidationKey =
  | "required"
  | "emailInvalid"
  | "nameTooLong"
  | "subjectTooLong"
  | "messageTooShort"
  | "messageTooLong";

type TextRule = {
  min?: number;
  max: number;
  tooShort?: ContactValidationKey;
  tooLong: ContactValidationKey;
  multiline?: boolean;
};

function text({ min = 1, max, tooShort, tooLong, multiline = false }: TextRule) {
  return z
    .string()
    .transform((value) => sanitizeText(value, { multiline }))
    .superRefine((value, context) => {
      const length = [...value].length;
      const issue: ContactValidationKey | null =
        length === 0 ? "required" : length < min ? (tooShort ?? "required") : length > max ? tooLong : null;
      if (issue) context.addIssue({ code: "custom", message: issue });
    });
}

export const contactFormSchema = z.object({
  fullName: text({ max: contactLimits.nameMax, tooLong: "nameTooLong" }),
  email: emailAddress,
  subject: text({ max: contactLimits.subjectMax, tooLong: "subjectTooLong" }),
  message: text({
    min: contactLimits.messageMin,
    max: contactLimits.messageMax,
    tooShort: "messageTooShort",
    tooLong: "messageTooLong",
    multiline: true,
  }),
});

export const contactRequestSchema = contactFormSchema.extend({
  /** Champ piège : invisible, une personne le laisse vide. */
  homepage: z.string().max(500).optional(),
  captchaToken: z.string().max(2048).optional(),
});

export type ContactRequest = z.output<typeof contactRequestSchema>;
