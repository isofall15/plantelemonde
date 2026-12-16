import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ProvisionalPage } from "@/components/layout/provisional-page";
import { initLocale } from "@/i18n/server";

export async function generateMetadata({ params }: PageProps<"/[locale]/a-propos">): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "about" });
  return { title: t("title"), description: t("description") };
}

// Page provisoire : la page « À propos » définitive est construite au Prompt 15.
export default async function AboutPage({ params }: PageProps<"/[locale]/a-propos">) {
  await initLocale(params);
  const t = await getTranslations("about");

  return <ProvisionalPage title={t("title")} lead={t("comingSoon")} />;
}
