import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { StatisticsScreen } from "@/components/statistics/statistics-screen";
import { podiumFixture } from "@/components/ui/styleguide/podium-fixture";
import { statisticsFixture } from "@/components/ui/styleguide/statistics-fixture";
import { initLocale } from "@/i18n/server";
import { isStyleguideEnabled } from "@/lib/utils/styleguide";

export const metadata: Metadata = {
  title: "Statistiques, aperçu",
  robots: { index: false, follow: false },
};

// La page des statistiques remplie de chiffres fixes : pour la relire, la tester et la capturer.
export default async function StatisticsPreviewPage({ params }: PageProps<"/[locale]/styleguide/statistiques">) {
  if (!isStyleguideEnabled(process.env)) notFound();
  await initLocale(params);

  return <StatisticsScreen statistics={statisticsFixture} podium={podiumFixture} />;
}
