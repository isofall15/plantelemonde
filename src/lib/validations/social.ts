// Schémas du réseau social, partagés par le navigateur et le serveur. Le serveur revalide toujours.
//
// Le message d'une erreur est une clé de traduction, sous `social.validation`.

import { z } from "zod";

import { reactionTypes, reportActions, reportReasons, reportTargets, socialLimits } from "@/constants/social";
import { sanitizeText } from "@/lib/security/sanitize";

export type CommentValidationKey = "required" | "tooLong";

export const commentText = z.string("required").transform((value, context) => {
  const clean = sanitizeText(value, { multiline: true });
  // En caractères, comme `char_length` en base : un emoji vaut un.
  const length = [...clean].length;
  if (length === 0) context.addIssue({ code: "custom", message: "required" });
  else if (length > socialLimits.commentMax) context.addIssue({ code: "custom", message: "tooLong" });
  return clean;
});

export const commentsQuerySchema = z.object({
  plantation: z.uuid(),
  cursor: z.string().min(1).max(300).optional(),
});

export const commentBodySchema = z.strictObject({
  plantation_id: z.uuid(),
  content: commentText,
  captcha_token: z.string().max(2048).optional(),
});

export type CommentBody = z.output<typeof commentBodySchema>;

export const commentParamsSchema = z.object({ id: z.uuid() });

export const reactionsQuerySchema = z.object({ plantation: z.uuid() });

export const reactionBodySchema = z.strictObject({
  plantation_id: z.uuid(),
  type: z.enum(reactionTypes),
});

export const reportBodySchema = z.strictObject({
  target_type: z.enum(reportTargets),
  target_id: z.uuid(),
  reason: z.enum(reportReasons),
  /** Message chiffré : la clé de ce seul message, pour que la modération puisse le lire. */
  message_key: z
    .string()
    .length(44)
    .regex(/^[A-Za-z0-9+/]{43}=$/)
    .optional(),
});

export type ReportBody = z.output<typeof reportBodySchema>;

/** Longueur maximale du motif d'une suppression : la même que dans l'administration des arbres. */
export const REMOVAL_REASON_MAX_LENGTH = 500;

export const resolveReportSchema = z
  .strictObject({
    target_type: z.enum(reportTargets),
    target_id: z.uuid(),
    action: z.enum(reportActions),
    /** Envoyé au planteur dont l'arbre est supprimé : seul endroit où il lira pourquoi. */
    reason: z
      .string()
      .transform((value) => sanitizeText(value, { multiline: true }))
      .refine((value) => [...value].length <= REMOVAL_REASON_MAX_LENGTH, "tooLong")
      .optional(),
  })
  .refine((input) => input.target_type !== "plantation" || input.action !== "removed" || Boolean(input.reason), {
    message: "required",
    path: ["reason"],
  });

export type ResolveReportInput = z.output<typeof resolveReportSchema>;

/** Pages de liste de l'espace personnel et de l'administration : un curseur illisible est ignoré. */
export const socialPageSchema = z.object({ suite: z.string().max(300).optional().catch(undefined) });
