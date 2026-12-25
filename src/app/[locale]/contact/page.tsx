import { ContactScreen } from "@/components/contact/contact-screen";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";
import { getPageSection } from "@/services/content/read";

// Page préparée à l'avance : seuls les horaires viennent de la base.
export const revalidate = 300;

export const generateMetadata = staticMetadata("/contact");

export default async function ContactPage({ params }: PageProps<"/[locale]/contact">) {
  const locale = await initLocale(params);
  return <ContactScreen hours={await getPageSection(locale, "contact.hours")} />;
}
