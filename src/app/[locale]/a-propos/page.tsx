import { AboutScreen } from "@/components/about/about-screen";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";
import { getPageSection, getTeam } from "@/services/content/read";
import { getPartners } from "@/services/partners/read";

// Page préparée à l'avance : les partenaires, l'équipe et l'histoire viennent de la base. La valeur
// reprend PARTNERS_REVALIDATE_SECONDS (300), vérifié par un test.
export const revalidate = 300;

export const generateMetadata = staticMetadata("/a-propos");

export default async function AboutPage({ params }: PageProps<"/[locale]/a-propos">) {
  const locale = await initLocale(params);
  const [partners, history, team] = await Promise.all([
    getPartners(locale),
    getPageSection(locale, "about.history"),
    getTeam(locale),
  ]);
  return <AboutScreen partners={partners} history={history} team={team} />;
}
