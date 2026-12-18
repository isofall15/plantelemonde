import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PrivacyScreen } from "@/components/legal/privacy-screen";
import { initLocale } from "@/i18n/server";

export async function generateMetadata({ params }: PageProps<"/[locale]/politique-de-confidentialite">): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "pages" });
  return { title: t("privacy.title"), description: t("privacy.description") };
}

export default async function PrivacyPage({ params }: PageProps<"/[locale]/politique-de-confidentialite">) {
  await initLocale(params);
  return <PrivacyScreen />;
}
