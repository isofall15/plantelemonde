import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { ProductEditorScreen } from "@/components/dashboard/product-editor-screen";
import { features } from "@/constants/features";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { productParamsSchema } from "@/lib/validations/product";
import { shopParamsSchema } from "@/lib/validations/shop";
import { readOwnProduct } from "@/services/products/own";
import { listCategories } from "@/services/products/read";
import { shopCountries } from "@/services/shops/form";
import { readMyShop } from "@/services/shops/read";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; id: string; productId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "dashboard.products" });
  return { title: t("editPageTitle"), description: t("editDescription") };
}

export default async function EditProductPage({ params }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/dashboard", locale);
  const { id, productId } = await params;
  const shopId = shopParamsSchema.safeParse({ id });
  const itemId = productParamsSchema.safeParse({ id: productId });
  const shop = features.marketplace && shopId.success ? await readMyShop(user.id, shopId.data.id) : null;
  if (!shop || !itemId.success) notFound();

  const product = await readOwnProduct(shop.id, itemId.data.id);
  // Un produit refusé par la modération se supprime depuis la liste, mais ne se corrige pas.
  if (!product || product.status === "rejected") notFound();
  const [categories, countries] = await Promise.all([listCategories(locale), shopCountries(locale)]);

  return (
    <ProductEditorScreen
      shop={shop}
      categories={categories}
      countries={countries}
      initial={product.values}
      product={product}
    />
  );
}
