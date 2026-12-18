import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PartnersScreen } from "@/components/partners/partners-screen";
import { initLocale } from "@/i18n/server";
import { getPartners } from "@/services/partners/read";

// Page préparée à l'avance. La valeur reprend PARTNERS_REVALIDATE_SECONDS (300), vérifié par un test.
export const revalidate = 300;

export async function generateMetadata({ params }: PageProps<"/[locale]/partenaires">): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "pages" });
  return { title: t("partners.title"), description: t("partners.description") };
}

export default async function PartnersPage({ params }: PageProps<"/[locale]/partenaires">) {
  const locale = await initLocale(params);
  return <PartnersScreen partners={await getPartners(locale)} />;
}
