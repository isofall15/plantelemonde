import { z } from "zod";

/** Numéro d'une page du classement, tel que l'adresse l'écrit : de 1 à 99, sans zéro devant. */
export const rankingPageSchema = z
  .string()
  .regex(/^[1-9]\d?$/)
  .transform(Number);
