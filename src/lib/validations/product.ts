// Schémas d'un produit. Le formulaire s'en sert pour répondre tout de suite ; le serveur revalide,
// nettoie et vérifie que le numéro existe.
//
// Le message d'une erreur est une clé de traduction, sous `dashboard.products.validation`.

import { z } from "zod";

import {
  CATEGORY_COUNT,
  currencyCodes,
  productLimits,
  productSorts,
  type ProductCurrency,
} from "@/constants/products";
import { fitsCurrency, parsePrice } from "@/lib/products/price";
import { sanitizeText } from "@/lib/security/sanitize";

import { cityField, countryCodeField, dialCodeField, localNumberField, text } from "./fields";

export type ProductValidationKey =
  | "required"
  | "tooShort"
  | "tooLong"
  | "phoneInvalid"
  | "priceInvalid"
  | "priceDecimals"
  | "rulesRequired";

const currency = z.enum(currencyCodes as [ProductCurrency, ...ProductCurrency[]], "required");

const price = z.string("required").transform((value, context) => {
  const amount = parsePrice(value);
  if (amount !== null) return amount;
  context.addIssue({ code: "custom", message: value.trim() === "" ? "required" : "priceInvalid" });
  return z.NEVER;
});

const categoryId = z
  .string("required")
  .regex(/^[1-9]\d?$/, "required")
  .transform(Number)
  .refine((value) => value <= CATEGORY_COUNT, "required");

const fields = z.object({
  name: text(productLimits.nameMin, productLimits.nameMax),
  description: text(1, productLimits.descriptionMax, true),
  price,
  currency,
  categoryId,
  countryCode: countryCodeField,
  city: cityField(productLimits.cityMax),
  dialCode: dialCodeField,
  /** Numéro WhatsApp, sans l'indicatif. */
  phone: localNumberField,
});

const wholeUnits = (value: { price: number; currency: ProductCurrency }, context: z.RefinementCtx) => {
  if (!fitsCurrency(value.price, value.currency)) {
    context.addIssue({ code: "custom", message: "priceDecimals", path: ["price"] });
  }
};

export const productFormSchema = fields.superRefine(wholeUnits);

/** Le formulaire de publication, avec la case de l'engagement. */
export const productPublishFormSchema = fields
  .extend({ acceptsRules: z.literal(true, "rulesRequired") })
  .superRefine(wholeUnits);

/** La publication demande l'engagement sur les produits autorisés. */
export const productCreateSchema = fields
  .extend({ shopId: z.uuid(), acceptsRules: z.literal(true, "rulesRequired") })
  .superRefine(wholeUnits);

export const productUpdateSchema = fields
  .extend({ removePhotos: z.array(z.uuid()).max(productLimits.photos).default([]) })
  .superRefine(wholeUnits);

export type ProductFormValues = z.input<typeof productFormSchema>;
export type ProductRequest = z.output<typeof productFormSchema>;
export type ProductCreate = z.output<typeof productCreateSchema>;
export type ProductUpdate = z.output<typeof productUpdateSchema>;

export const productParamsSchema = z.object({ id: z.uuid() });

const searched = (max: number) =>
  z
    .string()
    .max(max * 5)
    .transform((value) => sanitizeText(value))
    .pipe(z.string().min(1).max(max));

const amount = z.string().max(20).transform((value, context) => {
  const parsed = parsePrice(value);
  if (parsed !== null) return parsed;
  context.addIssue({ code: "custom" });
  return z.NEVER;
});

/** Paramètres de la route de la liste publique. Tout arrive en texte, par l'adresse. */
export const productQuerySchema = z.strictObject({
  q: searched(productLimits.searchMax).optional(),
  category: z
    .string()
    .regex(/^[1-9]\d?$/)
    .transform(Number)
    .pipe(z.number().max(CATEGORY_COUNT))
    .optional(),
  country: z.string().regex(/^[A-Z]{2}$/).optional(),
  city: searched(productLimits.cityMax).optional(),
  currency: currency.optional(),
  min: amount.optional(),
  max: amount.optional(),
  sort: z.enum(productSorts).optional(),
  cursor: z
    .string()
    .max(200)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
});

export type ProductQuery = z.output<typeof productQuerySchema>;
