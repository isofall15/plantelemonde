import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { ProductEditorScreen } from "@/components/dashboard/product-editor-screen";
import { features } from "@/constants/features";
import { productLimits } from "@/constants/products";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { shopParamsSchema } from "@/lib/validations/shop";
import { activeCount, listOwnProducts, newProductValues } from "@/services/products/own";
import { listCategories } from "@/services/products/read";
import { shopCountries } from "@/services/shops/form";
import { readMyShop } from "@/services/shops/read";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "dashboard.products" });
  return { title: t("newPageTitle"), description: t("newDescription") };
}

export default async function NewProductPage({ params }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/dashboard", locale);
  const parsed = shopParamsSchema.safeParse({ id: (await params).id });
  const shop = features.marketplace && parsed.success ? await readMyShop(user.id, parsed.data.id) : null;
  if (!shop) notFound();

  const [products, categories, countries] = await Promise.all([
    listOwnProducts(shop.id),
    listCategories(locale),
    shopCountries(locale),
  ]);
  return (
    <ProductEditorScreen
      shop={shop}
      categories={categories}
      countries={countries}
      initial={newProductValues(shop)}
      full={activeCount(products) >= productLimits.perShop}
    />
  );
}
