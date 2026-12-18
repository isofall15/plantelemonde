import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { GalleryScreen } from "@/components/gallery/gallery-screen";
import { galleryFixture } from "@/components/ui/styleguide/gallery-fixture";
import { initLocale } from "@/i18n/server";
import { isStyleguideEnabled } from "@/lib/utils/styleguide";

export const metadata: Metadata = {
  title: "Galerie, aperçu",
  robots: { index: false, follow: false },
};

// La galerie remplie d'arbres fixes : pour la relire, la tester et la capturer.
export default async function GalleryPreviewPage({ params }: PageProps<"/[locale]/styleguide/galerie">) {
  if (!isStyleguideEnabled(process.env)) notFound();
  await initLocale(params);

  return <GalleryScreen page={galleryFixture} number={1} />;
}
