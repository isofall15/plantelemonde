import { z } from "zod";

/** Le numéro d'une page d'actualités, à partir de 2 : la première est `/actualites`. */
export const newsPageSchema = z
  .string()
  .regex(/^([2-9]|[1-9]\d{1,3})$/)
  .transform(Number);
