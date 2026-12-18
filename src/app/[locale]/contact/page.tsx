import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ContactScreen } from "@/components/contact/contact-screen";
import { initLocale } from "@/i18n/server";

export async function generateMetadata({ params }: PageProps<"/[locale]/contact">): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "pages" });
  return { title: t("contact.title"), description: t("contact.description") };
}

export default async function ContactPage({ params }: PageProps<"/[locale]/contact">) {
  await initLocale(params);
  return <ContactScreen />;
}
