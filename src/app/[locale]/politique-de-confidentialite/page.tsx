import { PrivacyScreen } from "@/components/legal/privacy-screen";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";

export const generateMetadata = staticMetadata("/politique-de-confidentialite");

export default async function PrivacyPage({ params }: PageProps<"/[locale]/politique-de-confidentialite">) {
  await initLocale(params);
  return <PrivacyScreen />;
}
