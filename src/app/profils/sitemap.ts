import { z } from "zod";

import { profileSitemap, profileSitemapFiles } from "@/services/seo/sitemap";

export const revalidate = 3600;

// Le plan des profils est découpé en fichiers : /profils/sitemap/0.xml, 1.xml…
export const generateSitemaps = profileSitemapFiles;

const fileSchema = z.coerce.number().int().min(0).max(999);

export default async function sitemap({ id }: { id: Promise<string> }) {
  const file = fileSchema.safeParse(await id);
  return file.success ? profileSitemap(file.data) : [];
}
