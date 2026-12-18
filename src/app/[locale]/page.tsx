import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { HomeScreen } from "@/components/home/home-screen";
import { initLocale } from "@/i18n/server";
import { getLatestPlantations } from "@/services/gallery/read";
import { getPartners } from "@/services/partners/read";
import { getFeaturedPlanters } from "@/services/profile/public";
import { getHomeSummary } from "@/services/statistics/read";

// Page préparée à l'avance, la même pour tout le monde, relue une fois par minute.
export const revalidate = 60;

export async function generateMetadata({ params }: PageProps<"/[locale]">): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "home" });
  return { description: t("signature") };
}

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const locale = await initLocale(params);
  const [summary, latest, planters, partners] = await Promise.all([
    getHomeSummary(),
    getLatestPlantations(locale),
    getFeaturedPlanters(),
    getPartners(locale),
  ]);

  return <HomeScreen summary={summary} latest={latest} planters={planters} partners={partners} live />;
}
