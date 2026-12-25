import { notFound } from "next/navigation";

import { features } from "@/constants/features";
import { permanentRedirect } from "@/i18n/navigation";
import { initLocale } from "@/i18n/server";

// Il n'y a pas d'annuaire des boutiques : les produits de toutes les boutiques sont dans la
// marketplace, et chaque boutique a sa page, /boutique/[id].
export default async function ShopIndexPage({ params }: PageProps<"/[locale]/boutique">) {
  const locale = await initLocale(params);
  if (!features.marketplace) notFound();
  permanentRedirect({ href: "/marketplace", locale });
}
