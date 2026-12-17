import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { MapScreen } from "@/components/map/map-screen";
import { initLocale } from "@/i18n/server";

export async function generateMetadata({ params }: PageProps<"/[locale]/carte">): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "pages" });
  return { title: t("map.title"), description: t("map.description") };
}

export default async function MapPage({ params }: PageProps<"/[locale]/carte">) {
  await initLocale(params);
  return <MapScreen />;
}
