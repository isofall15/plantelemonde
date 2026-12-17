import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { StatisticsScreen } from "@/components/statistics/statistics-screen";
import { initLocale } from "@/i18n/server";
import { getStatistics } from "@/services/statistics/read";

export const revalidate = 60;

export async function generateMetadata({ params }: PageProps<"/[locale]/statistiques">): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "pages" });
  return { title: t("statistics.title"), description: t("statistics.description") };
}

export default async function StatisticsPage({ params }: PageProps<"/[locale]/statistiques">) {
  const locale = await initLocale(params);
  return <StatisticsScreen statistics={await getStatistics(locale)} live />;
}
