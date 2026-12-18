import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { AboutScreen } from "@/components/about/about-screen";
import { initLocale } from "@/i18n/server";
import { getPartners } from "@/services/partners/read";

// Page préparée à l'avance : seuls les partenaires viennent de la base. La valeur reprend
// PARTNERS_REVALIDATE_SECONDS (300), vérifié par un test.
export const revalidate = 300;

export async function generateMetadata({ params }: PageProps<"/[locale]/a-propos">): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "about" });
  return { title: t("title"), description: t("description") };
}

export default async function AboutPage({ params }: PageProps<"/[locale]/a-propos">) {
  const locale = await initLocale(params);
  return <AboutScreen partners={await getPartners(locale)} />;
}
