import { notFound } from "next/navigation";

import { MarketplaceScreen } from "@/components/marketplace/marketplace-screen";
import { features } from "@/constants/features";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";
import { getFirstProducts, listCategories } from "@/services/products/read";

// Page préparée à l'avance, relue une fois par minute : la même pour tout le monde. Les filtres de
// l'adresse (`?category=…`) ne la changent pas : le navigateur demande la sélection à /api/products.
// Les combinaisons de filtres sont déclarées « noindex » dans src/lib/security/headers.ts.
export const revalidate = 60;

export const generateMetadata = staticMetadata("/marketplace");

export default async function MarketplacePage({ params }: PageProps<"/[locale]/marketplace">) {
  const locale = await initLocale(params);
  if (!features.marketplace) notFound();
  const [page, categories] = await Promise.all([getFirstProducts(), listCategories(locale)]);

  return <MarketplaceScreen page={page} categories={categories} />;
}
