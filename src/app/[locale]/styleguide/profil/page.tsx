import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ProfileScreen } from "@/components/gallery/profile-screen";
import { galleryFixture, profileFixture } from "@/components/ui/styleguide/gallery-fixture";
import { initLocale } from "@/i18n/server";
import { isStyleguideEnabled } from "@/lib/utils/styleguide";

export const metadata: Metadata = {
  title: "Profil public, aperçu",
  robots: { index: false, follow: false },
};

// Un profil public rempli : pour le relire, le tester et le capturer.
export default async function ProfilePreviewPage({ params }: PageProps<"/[locale]/styleguide/profil">) {
  if (!isStyleguideEnabled(process.env)) notFound();
  await initLocale(params);

  return <ProfileScreen profile={profileFixture} page={{ ...galleryFixture, nextCursor: null }} structuredData="{}" />;
}
