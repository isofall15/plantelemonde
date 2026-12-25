import { z } from "zod";

import { shareCardKinds } from "@/constants/seo";
import { allLocales, defaultLocale } from "@/i18n/locales";

export const shareCardParamsSchema = z.object({
  kind: z.enum(shareCardKinds),
  // L'adresse d'un article ou l'identifiant d'une boutique ; le service vérifie la forme de chacun.
  key: z.string().regex(/^[a-z0-9-]{1,80}$/),
});

export const shareCardQuerySchema = z.object({ lang: z.enum(allLocales).default(defaultLocale) });
