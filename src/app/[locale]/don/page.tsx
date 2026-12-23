import { DonateScreen } from "@/components/donate/donate-screen";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";
import { donationsOpen } from "@/services/payments/create";

export const generateMetadata = staticMetadata("/don");

export default async function DonatePage({ params }: PageProps<"/[locale]/don">) {
  await initLocale(params);
  return <DonateScreen open={donationsOpen()} />;
}
