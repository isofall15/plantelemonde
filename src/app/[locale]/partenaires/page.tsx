import { PartnersScreen } from "@/components/partners/partners-screen";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";
import { getPartners } from "@/services/partners/read";

// Page préparée à l'avance. La valeur reprend PARTNERS_REVALIDATE_SECONDS (300), vérifié par un test.
export const revalidate = 300;

export const generateMetadata = staticMetadata("/partenaires");

export default async function PartnersPage({ params }: PageProps<"/[locale]/partenaires">) {
  const locale = await initLocale(params);
  return <PartnersScreen partners={await getPartners(locale)} />;
}
