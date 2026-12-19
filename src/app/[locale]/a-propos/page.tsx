import { AboutScreen } from "@/components/about/about-screen";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";
import { getPartners } from "@/services/partners/read";

// Page préparée à l'avance : seuls les partenaires viennent de la base. La valeur reprend
// PARTNERS_REVALIDATE_SECONDS (300), vérifié par un test.
export const revalidate = 300;

export const generateMetadata = staticMetadata("/a-propos");

export default async function AboutPage({ params }: PageProps<"/[locale]/a-propos">) {
  const locale = await initLocale(params);
  return <AboutScreen partners={await getPartners(locale)} />;
}
