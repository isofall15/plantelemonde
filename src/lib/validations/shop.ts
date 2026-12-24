// Schémas d'une boutique, partagés par le navigateur et le serveur. Le navigateur s'en sert pour
// répondre tout de suite ; le serveur revalide, nettoie et vérifie que le numéro existe.
//
// Le message d'une erreur est une clé de traduction, sous `dashboard.shops.validation`.

import { z } from "zod";

import { shopLimits } from "@/constants/shops";
import { locales } from "@/i18n/locales";
import { cityField, countryCodeField, dialCodeField, localNumberField, text } from "./fields";

export type ShopValidationKey = "required" | "tooShort" | "tooLong" | "phoneInvalid";

export const shopFormSchema = z.object({
  name: text(shopLimits.nameMin, shopLimits.nameMax),
  address: text(shopLimits.addressMin, shopLimits.addressMax),
  countryCode: countryCodeField,
  city: cityField(shopLimits.cityMax),
  dialCode: dialCodeField,
  phone: localNumberField,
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
