import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { TreeScreen } from "@/components/gallery/tree-screen";
import { galleryLimits } from "@/constants/gallery";
import { initLocale } from "@/i18n/server";
import { truncateText } from "@/lib/gallery/text";
import { pageMetadata } from "@/lib/seo/metadata";
import { formatDate } from "@/lib/utils/format";
import { profileParamsSchema } from "@/lib/validations/gallery";
import { getPublicTree } from "@/services/gallery/tree";

// Préparée à la première visite, puis relue une fois par minute. La valeur est lue dans le fichier
// sans être évaluée : elle reprend GALLERY_REVALIDATE_SECONDS, comme le profil public.
export const revalidate = 60;

export function generateStaticParams() {
  return [];
}

type Props = PageProps<"/[locale]/galerie/arbre/[id]">;

async function treeOf(params: Props["params"]) {
  const locale = await initLocale(params);
  // Le même contrôle qu'un profil : un identifiant, rien d'autre.
  const id = profileParamsSchema.safeParse({ id: (await params).id });
  return { locale, tree: id.success ? await getPublicTree(id.data.id, locale) : null };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, tree } = await treeOf(params);
  if (!tree) return { robots: { index: false, follow: false } };

  const t = await getTranslations({ locale, namespace: "gallery.tree" });
  const place = [tree.city, tree.country].filter(Boolean).join(", ");
  return pageMetadata(locale, {
    href: { pathname: "/galerie/arbre/[id]", params: { id: tree.id } },
    title: t("title", { tree: tree.tree, place }),
    description: tree.message
      ? truncateText(tree.message, galleryLimits.descriptionChars)
      : t("description", { place, date: formatDate(tree.plantedOn, locale) }),
    image: tree.photo.medium.src,
  });
}

export default async function TreePage({ params }: Props) {
  const { tree } = await treeOf(params);
  if (!tree) notFound();

  return <TreeScreen tree={tree} />;
}
