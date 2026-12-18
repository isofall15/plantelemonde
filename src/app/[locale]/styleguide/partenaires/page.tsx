import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PartnersScreen } from "@/components/partners/partners-screen";
import { partnersFixture } from "@/components/ui/styleguide/public-fixture";
import { initLocale } from "@/i18n/server";
import { isStyleguideEnabled } from "@/lib/utils/styleguide";

export const metadata: Metadata = {
  title: "Partenaires, aperçu",
  robots: { index: false, follow: false },
};

// La page remplie de partenaires fixes : pour la relire, la tester et la capturer.
export default async function PartnersPreviewPage({ params }: PageProps<"/[locale]/styleguide/partenaires">) {
  if (!isStyleguideEnabled(process.env)) notFound();
  await initLocale(params);

  return <PartnersScreen partners={partnersFixture} />;
}
