import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { HomeScreen } from "@/components/home/home-screen";
import { homeFixture } from "@/components/ui/styleguide/public-fixture";
import { initLocale } from "@/i18n/server";
import { isStyleguideEnabled } from "@/lib/utils/styleguide";

export const metadata: Metadata = {
  title: "Accueil, aperçu",
  robots: { index: false, follow: false },
};

// L'accueil rempli de données fixes : pour le relire, le tester et le capturer.
export default async function HomePreviewPage({ params }: PageProps<"/[locale]/styleguide/accueil">) {
  if (!isStyleguideEnabled(process.env)) notFound();
  await initLocale(params);

  return <HomeScreen {...homeFixture} />;
}
