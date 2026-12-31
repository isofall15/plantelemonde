// Schémas de l'administration complète (Prompt 24), partagés par le navigateur et le serveur.

import { z } from "zod";

import { auditActionNames } from "@/constants/audit";
import { dailyPlantationRange, switchSettings } from "@/constants/settings";
import { partnerCategories } from "@/lib/partners/types";
import { sanitizeText } from "@/lib/security/sanitize";

import { REASON_MAX_LENGTH } from "./admin";

const id = z.uuid("invalid");

/** Un texte d'une ligne ou de plusieurs, nettoyé, de longueur bornée. */
const text = (max: number, { min = 1, multiline = false }: { min?: number; multiline?: boolean } = {}) =>
  z.string("invalid").transform((value, context) => {
    const clean = sanitizeText(value, { multiline });
    const length = [...clean].length;
    if (length < min) context.addIssue({ code: "custom", message: "required" });
    else if (length > max) context.addIssue({ code: "custom", message: "tooLong" });
    return clean;
  });

const reason = text(REASON_MAX_LENGTH, { multiline: true });

// Ce qui vient de l'adresse d'une page : une valeur illisible est ignorée.
const optional = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);
const cursor = optional(z.string().min(1).max(300));
const day = optional(z.iso.date());

export const confirmIdentitySchema = z.strictObject({ password: z.string("invalid").min(1, "required").max(200) });

// Modération ---------------------------------------------------------------------

export const gallerySearchSchema = z.object({ etat: z.enum(["visible", "masquee"]).catch("visible"), suite: cursor });
export const photoVisibilitySchema = z.strictObject({ id, hidden: z.boolean("invalid"), reason });

export const commentSearchSchema = z.object({
  etat: z.enum(["visible", "hidden", "deleted"]).catch("visible"),
  suite: cursor,
});
export const moderateCommentSchema = z.strictObject({ id, action: z.enum(["hide", "restore"], "invalid") });
export const deleteCommentSchema = z.strictObject({ id, reason });

export const reportSearchSchema = z.object({ vue: z.enum(["ouverts", "traites"]).catch("ouverts"), suite: cursor });

// Marketplace ----------------------------------------------------------------------

export const shopSearchSchema = z.object({
  etat: optional(z.enum(["draft", "active", "suspended", "closed"])),
  suite: cursor,
});
export const moderateShopSchema = z.strictObject({ id, suspend: z.boolean("invalid"), reason });
export const verifyShopSchema = z.strictObject({ id, verified: z.boolean("invalid") });

export const productSearchSchema = z.object({
  etat: z.enum(["published", "suspended", "rejected"]).catch("published"),
  suite: cursor,
});
export const moderateProductSchema = z.strictObject({ id, suspend: z.boolean("invalid"), reason });
export const rejectProductSchema = z.strictObject({ id, reason });

// Contenus ----------------------------------------------------------------------------

const slug = z
  .string("invalid")
  .trim()
  .min(1, "required")
  .max(80, "tooLong")
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "invalid");

const optionalText = (max: number, multiline = false) => text(max, { min: 0, multiline });

export const articleSchema = z.strictObject({
  id: id.optional(),
  slug,
  titleFr: text(150),
  titleEn: optionalText(150),
  summaryFr: text(300),
  summaryEn: optionalText(300),
  bodyFr: text(20_000, { multiline: true }),
  bodyEn: optionalText(20_000, true),
  status: z.enum(["draft", "published"], "invalid"),
});

export const teamMemberSchema = z.strictObject({
  id: id.optional(),
  name: text(120),
  roleFr: text(120),
  roleEn: optionalText(120),
  bioFr: optionalText(400, true),
  bioEn: optionalText(400, true),
  position: z.coerce.number<number>().int("invalid").min(0, "invalid").max(999, "invalid"),
  active: z.boolean("invalid"),
});

export const partnerSchema = z.strictObject({
  id: id.optional(),
  name: text(150),
  descriptionFr: text(600, { multiline: true }),
  descriptionEn: optionalText(600, true),
  category: z.enum(partnerCategories, "invalid"),
  website: z.union([z.literal(""), z.url({ protocol: /^https?$/, error: "invalid" }).max(300, "tooLong")]),
  position: z.coerce.number<number>().int("invalid").min(0, "invalid").max(999, "invalid"),
  active: z.boolean("invalid"),
});

export const pageSectionKeys = ["about.history", "contact.hours"] as const;
export type PageSectionKey = (typeof pageSectionKeys)[number];

export const pageSectionSchema = z.strictObject({
  key: z.enum(pageSectionKeys, "invalid"),
  bodyFr: optionalText(5000, true),
  bodyEn: optionalText(5000, true),
});

export const categorySchema = z.strictObject({
  id: z.number("invalid").int().min(1).max(32_767),
  nameFr: text(60),
  nameEn: text(60),
  active: z.boolean("invalid"),
});

export const deleteContentSchema = z.strictObject({ id, reason });

// Finances, journal, réglages --------------------------------------------------------

export const financeViews = ["sponsoring", "abonnements", "paiements", "anomalies", "remboursements"] as const;
export type FinanceView = (typeof financeViews)[number];

export const financeSearchSchema = z.object({ vue: z.enum(financeViews).catch("sponsoring"), suite: cursor });

export const refundSchema = z.strictObject({
  transactionId: id,
  /** Montant saisi, en unités de la devise : « 5000 » ou « 10,50 ». */
  amount: z.string("invalid").trim().min(1, "required").max(20, "tooLong"),
  currency: z.string("invalid").regex(/^[A-Z]{3}$/, "invalid"),
  reference: text(100),
  reason,
});

export const auditSearchSchema = z.object({
  action: optional(z.enum(auditActionNames)),
  /** Adresse e-mail ou identifiant de la personne qui a agi. */
  acteur: optional(z.string().trim().min(1).max(254)),
  depuis: day,
  jusqua: day,
  suite: cursor,
});

export const settingSchema = z.discriminatedUnion("key", [
  z.strictObject({ key: z.enum(switchSettings), value: z.boolean("invalid") }),
  z.strictObject({
    key: z.literal("plantations.daily_limit"),
    value: z.number("invalid").int().min(dailyPlantationRange.min).max(dailyPlantationRange.max),
  }),
]);

/** Filtres d'un export : une période. */
export const exportSchema = z.strictObject({ from: z.iso.date().optional(), to: z.iso.date().optional() });

export type ArticleInput = z.output<typeof articleSchema>;
export type TeamMemberInput = z.output<typeof teamMemberSchema>;
export type PartnerInput = z.output<typeof partnerSchema>;
export type PageSectionInput = z.output<typeof pageSectionSchema>;
export type CategoryInput = z.output<typeof categorySchema>;
export type RefundInput = z.output<typeof refundSchema>;
export type SettingInput = z.output<typeof settingSchema>;
export type AuditSearch = z.output<typeof auditSearchSchema>;
export type ExportInput = z.output<typeof exportSchema>;
