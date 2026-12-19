import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { ProfileScreen } from "@/components/gallery/profile-screen";
import { galleryLimits } from "@/constants/gallery";
import { SITE_NAME } from "@/constants/site";
import { initLocale } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo/metadata";
import { pageUrl } from "@/lib/seo/urls";
import { personData, serializeStructuredData } from "@/lib/gallery/structured-data";
import { truncateText } from "@/lib/gallery/text";
import { profileParamsSchema } from "@/lib/validations/gallery";
import { getGalleryPage } from "@/services/gallery/read";
import { getPublicProfile } from "@/services/profile/public";

// Un profil est préparé à la première visite, puis relu une fois par minute. Un compte suspendu ou
// supprimé, ou sans arbre approuvé, répond « introuvable » : comme une adresse qui n'existe pas.
// Next lit cette valeur dans le fichier, sans l'évaluer : une constante importée est refusée. Elle
// reprend GALLERY_REVALIDATE_SECONDS (60), vérifié par un test.
export const revalidate = 60;

export function generateStaticParams() {
  return [];
}

type Props = PageProps<"/[locale]/profil/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const id = profileParamsSchema.safeParse({ id: (await params).id });
  const profile = id.success ? await getPublicProfile(id.data.id, locale) : null;
  if (!profile) return { robots: { index: false, follow: false } };

  const t = await getTranslations({ locale, namespace: "publicProfile" });
  const name = profile.name || t("anonymous");
  return pageMetadata(locale, {
    href: { pathname: "/profil/[id]", params: { id: profile.id } },
    title: name,
    description: profile.bio
      ? truncateText(profile.bio, galleryLimits.descriptionChars)
      : t("description", { name, count: profile.trees }),
    ...(profile.avatar ? { image: profile.avatar } : {}),
    type: "profile",
  });
}

export default async function PublicProfilePage({ params }: Props) {
  const locale = await initLocale(params);
  const id = profileParamsSchema.safeParse({ id: (await params).id });
  if (!id.success) notFound();

  const profile = await getPublicProfile(id.data.id, locale);
  if (!profile) notFound();

  const t = await getTranslations({ locale, namespace: "publicProfile" });
  const url = pageUrl(locale, { pathname: "/profil/[id]", params: { id: profile.id } });
  const structuredData = serializeStructuredData(
    personData(profile, { url, name: profile.name || t("anonymous"), site: SITE_NAME }),
  );

  return (
    <ProfileScreen
      profile={profile}
      page={await getGalleryPage(locale, 1, { planter: profile.id })}
      structuredData={structuredData}
    />
  );
}
