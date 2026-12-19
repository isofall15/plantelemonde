import { HomeScreen } from "@/components/home/home-screen";
import { JsonLd } from "@/components/layout/json-ld";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";
import { organizationData, websiteData } from "@/lib/seo/structured-data";
import { getLatestPlantations } from "@/services/gallery/read";
import { getPartners } from "@/services/partners/read";
import { getFeaturedPlanters } from "@/services/profile/public";
import { getHomeSummary } from "@/services/statistics/read";

// Page préparée à l'avance, la même pour tout le monde, relue une fois par minute.
export const revalidate = 60;

export const generateMetadata = staticMetadata("/");

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const locale = await initLocale(params);
  const [summary, latest, planters, partners] = await Promise.all([
    getHomeSummary(),
    getLatestPlantations(locale),
    getFeaturedPlanters(),
    getPartners(locale),
  ]);

  return (
    <>
      <HomeScreen summary={summary} latest={latest} planters={planters} partners={partners} live />
      <JsonLd data={organizationData()} />
      <JsonLd data={websiteData(locale)} />
    </>
  );
}
