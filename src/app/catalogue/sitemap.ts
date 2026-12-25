import { z } from "zod";

import { catalogueSitemap, catalogueSitemapFiles } from "@/services/seo/sitemap";

export const revalidate = 3600;

// Les boutiques ouvertes et leurs produits, découpés en fichiers : /catalogue/sitemap/0.xml, 1.xml…
export const generateSitemaps = catalogueSitemapFiles;

const fileSchema = z.coerce.number().int().min(0).max(999);

export default async function sitemap({ id }: { id: Promise<string> }) {
  const file = fileSchema.safeParse(await id);
  return file.success ? catalogueSitemap(file.data) : [];
}
