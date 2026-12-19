import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { GalleryScreen } from "@/components/gallery/gallery-screen";
import { initLocale } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo/metadata";
import { galleryPageSchema } from "@/lib/validations/gallery";
import { getGalleryPage } from "@/services/gallery/read";

// Next lit cette valeur dans le fichier, sans l'évaluer : une constante importée est refusée. Elle
// reprend GALLERY_REVALIDATE_SECONDS (60), vérifié par un test.
export const revalidate = 60;

// Les pages numérotées sont celles que suivent les moteurs de recherche : chacune est préparée à la
// première visite, puis relue une fois par minute. Une page au-delà de la dernière n'existe pas.
export function generateStaticParams() {
  return [];
}

type Props = PageProps<"/[locale]/galerie/page/[page]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const page = galleryPageSchema.safeParse((await params).page);
  if (!page.success) return {};

  const t = await getTranslations({ locale, namespace: "gallery" });
  const seo = await getTranslations({ locale, namespace: "seo" });
  return pageMetadata(locale, {
    href: { pathname: "/galerie/page/[page]", params: { page: String(page.data) } },
    title: t("pageTitle", { page: page.data }),
    description: seo("galleryPageDescription", { page: page.data }),
  });
}

export default async function GalleryNumberedPage({ params }: Props) {
  const locale = await initLocale(params);
  const number = galleryPageSchema.safeParse((await params).page);
  if (!number.success) notFound();

  const page = await getGalleryPage(locale, number.data);
  // Avant la fin des arbres : une page vide, ou une base muette au build, n'est pas une page.
  if (page === null || page.items.length === 0) notFound();

  return <GalleryScreen page={page} number={number.data} />;
}
