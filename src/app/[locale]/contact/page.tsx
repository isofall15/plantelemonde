import { ContactScreen } from "@/components/contact/contact-screen";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";

export const generateMetadata = staticMetadata("/contact");

export default async function ContactPage({ params }: PageProps<"/[locale]/contact">) {
  await initLocale(params);
  return <ContactScreen />;
}
