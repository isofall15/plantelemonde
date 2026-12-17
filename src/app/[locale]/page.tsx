import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { MapSection } from "@/components/home/map-section";
import { ProvisionalPage } from "@/components/layout/provisional-page";
import { Wordmark } from "@/components/layout/wordmark";
import { initLocale } from "@/i18n/server";

export async function generateMetadata({ params }: PageProps<"/[locale]">): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "home" });
  return { description: t("signature") };
}

// Page provisoire : l'accueil définitif est construit au Prompt 15.
export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const locale = await initLocale(params);
  const t = await getTranslations("home");

  return (
    <ProvisionalPage
      title={<Wordmark />}
      lead={t("slogan")}
      note={t("signature")}
      below={<MapSection locale={locale} title={t("map.title")} open={t("map.open")} label={t("map.label")} />}
    />
  );
}
