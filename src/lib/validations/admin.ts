// Schémas de l'administration, partagés par le navigateur et le serveur. Le serveur revalide toujours.

import { z } from "zod";

import { sanitizeText } from "@/lib/security/sanitize";
import type { AppRole } from "@/lib/security/route-policy";

import { plantationStatuses } from "./plantation";

/** Longueur maximale d'un motif : suppression d'un arbre, suspension ou réactivation d'un compte. */
export const REASON_MAX_LENGTH = 500;

const reason = z.string("invalid").transform((value, context) => {
  const clean = sanitizeText(value, { multiline: true });
  const length = [...clean].length;
  if (length === 0) context.addIssue({ code: "custom", message: "required" });
  else if (length > REASON_MAX_LENGTH) context.addIssue({ code: "custom", message: "tooLong" });
  return clean;
});

// Ce qui vient de l'adresse de la page : une valeur illisible est ignorée, elle ne fait pas d'erreur.
const optional = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);
const cursor = optional(z.string().min(1).max(300));

/** Recherche dans la file des déclarations. Sans état choisi, ce sont celles qui attendent. */
export const queueSearchSchema = z.object({
  statut: z.enum(plantationStatuses).catch("pending"),
  pays: optional(z.string().regex(/^[A-Z]{2}$/)),
  arbre: optional(z.coerce.number<string>().int().min(1).max(32_767)),
  verifier: optional(z.literal("1")),
  depuis: optional(z.iso.date()),
  jusqua: optional(z.iso.date()),
  ville: optional(z.string().trim().min(1).max(100)),
  /** Les déclarations d'une personne, depuis sa fiche : son identifiant, jamais son adresse. */
  planteur: optional(z.uuid()),
  suite: cursor,
});

export type QueueSearch = z.output<typeof queueSearchSchema>;

/** La décision annoncée en haut de la file, au retour d'une fiche. */
export const queueDoneSchema = z
  .enum(["approve", "reject", "request_correction", "flag", "remove"])
  .nullable()
  .catch(null);

export type QueueDone = NonNullable<z.output<typeof queueDoneSchema>>;

export const accountSearchSchema = z.object({
  q: optional(z.string().trim().min(1).max(254)),
  suite: cursor,
});

export type AccountSearch = z.output<typeof accountSearchSchema>;

const id = z.uuid("invalid");

export const removePlantationSchema = z.strictObject({
  id,
  /** Le `updated_at` de la déclaration telle que la personne qui modère l'a vue. */
  seen_at: z.iso.datetime({ offset: true, message: "invalid" }),
  reason,
  /** La suppression ne se défait pas : elle est confirmée. */
  confirm: z.literal(true, "required"),
});

export const accountStatusSchema = z.strictObject({ id, reason });

/** Les rôles qui se donnent et se retirent à la main. `planter` vient seul, `seller` plus tard. */
export const assignableRoles = ["moderator", "admin", "superadmin"] as const satisfies readonly AppRole[];

export type AssignableRole = (typeof assignableRoles)[number];

export const roleChangeSchema = z.strictObject({
  id,
  role: z.enum(assignableRoles, "invalid"),
  /** Obligatoire pour se retirer un rôle à soi-même. */
  confirm_self: z.boolean("invalid").optional(),
});

export type RemovePlantationInput = z.output<typeof removePlantationSchema>;
export type AccountStatusInput = z.output<typeof accountStatusSchema>;
export type RoleChangeInput = z.output<typeof roleChangeSchema>;
