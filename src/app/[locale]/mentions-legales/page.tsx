import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { LegalNoticeScreen } from "@/components/legal/legal-notice-screen";
import { initLocale } from "@/i18n/server";

export async function generateMetadata({ params }: PageProps<"/[locale]/mentions-legales">): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "pages" });
  return { title: t("legalNotice.title"), description: t("legalNotice.description") };
}

export default async function LegalNoticePage({ params }: PageProps<"/[locale]/mentions-legales">) {
  await initLocale(params);
  return <LegalNoticeScreen />;
}
