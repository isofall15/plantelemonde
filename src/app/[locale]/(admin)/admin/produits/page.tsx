import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ProductsScreen } from "@/components/admin/products-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { productSearchSchema } from "@/lib/validations/admin-tools";
import { isAdmin } from "@/services/admin/access";
import { listProductsForReview } from "@/services/admin/shops";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.products" });
  return { title: t("title"), description: t("description") };
}

export default async function AdminProductsPage({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/admin", locale);
  const search = productSearchSchema.parse(await searchParams);

  return <ProductsScreen page={await listProductsForReview(user, search)} state={search.etat} admin={isAdmin(user)} />;
}
