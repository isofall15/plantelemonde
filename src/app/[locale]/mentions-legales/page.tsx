import { LegalNoticeScreen } from "@/components/legal/legal-notice-screen";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";

export const generateMetadata = staticMetadata("/mentions-legales");

export default async function LegalNoticePage({ params }: PageProps<"/[locale]/mentions-legales">) {
  await initLocale(params);
  return <LegalNoticeScreen />;
}
