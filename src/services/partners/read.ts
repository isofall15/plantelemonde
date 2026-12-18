import "server-only";

// Les partenaires actifs, lus sans session : la RLS ne montre qu'eux à un visiteur.

import { unstable_cache } from "next/cache";
import { z } from "zod";

import { cacheTags } from "@/constants/cache-tags";
import { PARTNER_LOGO_BUCKET } from "@/constants/storage";
import type { Locale } from "@/i18n/locales";
import { partnerCategories, type Partner } from "@/lib/partners/types";
import { AppError } from "@/lib/security/errors";
import { createPublicSupabase } from "@/lib/supabase/public";
import { orNullWhileBuilding } from "@/services/gallery/read";
import { nameIn } from "@/services/plantations/reference-lists";

const TIMEOUT_MS = 10_000;
/** Bien au-delà de ce qu'une page peut montrer : une requête a toujours une limite. */
const MAX_PARTNERS = 120;

export const PARTNERS_REVALIDATE_SECONDS = 300;

const rowsSchema = z.array(
  z.object({
    id: z.uuid(),
    name: z.string(),
    descriptions: z.record(z.string(), z.string()),
    category: z.enum(partnerCategories),
    logo_path: z.string().nullable(),
    // Vérifiée ici parce qu'elle finira dans un lien.
    website: z.url({ protocol: /^https?$/ }).nullable(),
  }),
);

async function readPartners(): Promise<z.output<typeof rowsSchema>> {
  const { data, error } = await createPublicSupabase()
    .from("partners")
    .select("id, name, descriptions, category, logo_path, website")
    .eq("active", true)
    .order("category")
    .order("position")
    .order("name")
    .limit(MAX_PARTNERS)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw new AppError("INTERNAL", { cause: error });
  const result = rowsSchema.safeParse(data);
  if (!result.success) throw new AppError("INTERNAL", { cause: result.error });
  return result.data;
}

const readCachedPartners = unstable_cache(readPartners, ["partners:active"], {
  tags: [cacheTags.partners],
  revalidate: PARTNERS_REVALIDATE_SECONDS,
});

/** Les partenaires de la page, ou `null` si la base était injoignable au moment du build. */
export async function getPartners(locale: Locale): Promise<Partner[] | null> {
  const rows = await orNullWhileBuilding(readCachedPartners);
  if (!rows) return null;

  const storage = createPublicSupabase().storage.from(PARTNER_LOGO_BUCKET);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: nameIn(row.descriptions, locale),
    category: row.category,
    logo: row.logo_path ? storage.getPublicUrl(row.logo_path).data.publicUrl : null,
    website: row.website,
  }));
}
