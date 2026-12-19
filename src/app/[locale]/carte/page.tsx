import { MapScreen } from "@/components/map/map-screen";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";

export const generateMetadata = staticMetadata("/carte");

export default async function MapPage({ params }: PageProps<"/[locale]/carte">) {
  await initLocale(params);
  return <MapScreen />;
}
