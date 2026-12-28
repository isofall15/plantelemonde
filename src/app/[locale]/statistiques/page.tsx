import { StatisticsScreen } from "@/components/statistics/statistics-screen";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";
import { getPodium } from "@/services/profile/public";
import { getStatistics } from "@/services/statistics/read";

export const revalidate = 60;

export const generateMetadata = staticMetadata("/statistiques");

export default async function StatisticsPage({ params }: PageProps<"/[locale]/statistiques">) {
  const locale = await initLocale(params);
  const [statistics, podium] = await Promise.all([getStatistics(locale), getPodium()]);
  return <StatisticsScreen statistics={statistics} podium={podium} live />;
}
