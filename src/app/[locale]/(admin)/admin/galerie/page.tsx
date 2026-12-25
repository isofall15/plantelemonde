import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { GalleryScreen } from "@/components/admin/gallery-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { gallerySearchSchema } from "@/lib/validations/admin-tools";
import { isAdmin } from "@/services/admin/access";
import { listGalleryPhotos } from "@/services/admin/gallery";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.gallery" });
  return { title: t("title"), description: t("description") };
}

export default async function GalleryPage({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/admin", locale);
  const search = gallerySearchSchema.parse(await searchParams);

  return <GalleryScreen page={await listGalleryPhotos(user, search, locale)} state={search.etat} admin={isAdmin(user)} />;
}
