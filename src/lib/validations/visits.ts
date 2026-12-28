// Schémas des statistiques de visite.

import { z } from "zod";

import { visitPeriods } from "@/constants/visits";

export const visitSchema = z.strictObject({
  path: z.string().min(1).max(300),
  visit: z.boolean(),
  visitor: z.boolean(),
  from: z.string().max(253),
});
export type VisitInput = z.output<typeof visitSchema>;

export const visitSearchSchema = z.object({ periode: z.enum(visitPeriods).catch("30") });
