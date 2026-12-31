import { DonateScreen } from "@/components/donate/donate-screen";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";
import { donationsOpen } from "@/services/payments/create";

export const generateMetadata = staticMetadata("/sponsoring");

export default async function DonatePage({ params }: PageProps<"/[locale]/sponsoring">) {
  await initLocale(params);
  return <DonateScreen open={donationsOpen()} />;
}
