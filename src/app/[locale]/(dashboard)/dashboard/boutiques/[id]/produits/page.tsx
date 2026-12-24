import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { ShopProductsScreen } from "@/components/dashboard/shop-products-screen";
import { features } from "@/constants/features";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { shopParamsSchema } from "@/lib/validations/shop";
import { activeCount, listOwnProducts } from "@/services/products/own";
import { readMyShop } from "@/services/shops/read";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "dashboard.products" });
  return { title: t("pageTitle"), description: t("description") };
}

export default async function ShopProductsPage({ params }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/dashboard", locale);
  const parsed = shopParamsSchema.safeParse({ id: (await params).id });
  const shop = features.marketplace && parsed.success ? await readMyShop(user.id, parsed.data.id) : null;
  if (!shop) notFound();

  const products = await listOwnProducts(shop.id);
  return <ShopProductsScreen shop={shop} products={products} active={activeCount(products)} />;
}
