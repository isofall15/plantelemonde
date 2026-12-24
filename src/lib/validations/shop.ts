// Schémas d'une boutique, partagés par le navigateur et le serveur. Le navigateur s'en sert pour
// répondre tout de suite ; le serveur revalide, nettoie et vérifie que le numéro existe.
//
// Le message d'une erreur est une clé de traduction, sous `dashboard.shops.validation`.

import { z } from "zod";

import { shopLimits } from "@/constants/shops";
import { locales } from "@/i18n/locales";
import { sanitizeText } from "@/lib/security/sanitize";

export type ShopValidationKey = "required" | "tooShort" | "tooLong" | "phoneInvalid";

/** Texte obligatoire, compté en caractères comme `char_length` en base, une fois nettoyé. */
function text(min: number, max: number, multiline = false) {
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

/** Le numéro sans l'indicatif. Espaces, points, tirets et parenthèses sont admis à la saisie. */
const localNumber = z.string("required").superRefine((value, context) => {
  if (value.trim() === "") context.addIssue({ code: "custom", message: "required" });
  else if (!/^\d{4,14}$/.test(value.replace(/[\s.\-()]/g, ""))) {
    context.addIssue({ code: "custom", message: "phoneInvalid" });
  }
});

export const shopFormSchema = z.object({
  name: text(shopLimits.nameMin, shopLimits.nameMax),
  address: text(shopLimits.addressMin, shopLimits.addressMax),
  countryCode: z.string().regex(/^[A-Z]{2}$/, "required"),
  // Une ville sans lettre ni chiffre ne désigne aucune localité.
  city: text(1, shopLimits.cityMax).refine((value) => value === "" || /[\p{L}\p{N}]/u.test(value), "required"),
  dialCode: z.string().regex(/^\+\d{1,3}$/, "required"),
  phone: localNumber,
  description: text(1, shopLimits.descriptionMax, true),
});

export type ShopFormValues = z.input<typeof shopFormSchema>;
export type ShopRequest = z.output<typeof shopFormSchema>;

export const shopParamsSchema = z.object({ id: z.uuid() });

export const subscriptionRequestSchema = z.object({ locale: z.enum(locales) });

export const subscriptionReference = z.string().regex(/^SUB-[A-Z0-9]{16}$/);
export const subscriptionStatusSchema = z.object({ ref: subscriptionReference });

/** Page de l'historique des paiements, à partir de 1. */
export const shopPageSchema = z.object({ page: z.coerce.number().int().min(1).max(1000).catch(1) });
