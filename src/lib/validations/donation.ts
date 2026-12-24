// Schémas d'un don, partagés par le navigateur et le serveur. Le navigateur s'en sert pour répondre
// tout de suite ; le serveur revalide, nettoie et calcule seul le montant demandé à SasPay.
//
// Le message d'une erreur est une clé de traduction, sous `donate.validation`.

import { z } from "zod";

import { donationLimits } from "@/constants/limits";
import { locales, previewLocales } from "@/i18n/locales";
import { chosenAmount, isAllowedAmount } from "@/lib/payments/donation-amount";
import { offeredMethods } from "@/lib/payments/money";
import { sanitizeText } from "@/lib/security/sanitize";

import { emailAddress } from "./auth";

export { amountBounds, chosenAmount, isAllowedAmount } from "@/lib/payments/donation-amount";

export type DonationValidationKey = "required" | "emailInvalid" | "nameTooLong" | "amountRange";

const donorName = z
  .string()
  .transform((value) => sanitizeText(value))
  .superRefine((value, context) => {
    const length = [...value].length;
    if (length === 0) context.addIssue({ code: "custom", message: "required" });
    else if (length > donationLimits.nameMax) context.addIssue({ code: "custom", message: "nameTooLong" });
  });

export const donorSchema = z.object({ name: donorName, email: emailAddress });

/** Les champs de l'écran. */
export const donationFormSchema = donorSchema
  .extend({
    method: z.enum(["mobileMoney", "card"]),
    preset: z.number().int().nullable(),
    custom: z.string().max(20),
  })
  .superRefine((values, context) => {
    const amount = chosenAmount(values);
    if (amount === null || !isAllowedAmount(values.method, amount)) {
      context.addIssue({ code: "custom", message: "amountRange", path: ["custom"] });
    }
  });

export const donationRequestSchema = donorSchema
  .extend({
    method: z.enum(["mobileMoney", "card"]).refine((method) => offeredMethods.includes(method)),
    /** En unités entières de la devise du moyen choisi. */
    amount: z.number().int().positive(),
    locale: z.enum([...locales, ...previewLocales]),
    captchaToken: z.string().max(2048).optional(),
  })
  .strict()
  .superRefine(({ method, amount }, context) => {
    if (!isAllowedAmount(method, amount)) {
      context.addIssue({ code: "custom", message: "amountRange", path: ["amount"] });
    }
  });

export type DonationRequest = z.output<typeof donationRequestSchema>;

export const txReference = z.string().regex(/^DON-[A-Z0-9]{16}$/);

export const donationLookupSchema = z.object({
  ref: txReference,
  /** Jeton du lien signé. */
  t: z.string().max(100).optional(),
});

export const donationPageSchema = z.object({ page: z.coerce.number().int().min(1).max(500).catch(1) });

/** Un événement de SasPay. Seuls ces champs sont lus ; tout le reste est revérifié à la source. */
export const webhookEventSchema = z.object({
  event: z.string().min(1).max(80),
  data: z.object({ id: z.string().max(100).optional(), network: z.string().max(40).nullish() }),
});

export type WebhookEvent = z.output<typeof webhookEventSchema>;
