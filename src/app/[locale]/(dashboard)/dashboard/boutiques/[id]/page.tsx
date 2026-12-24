import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { ShopScreen } from "@/components/dashboard/shop-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { shopPageSchema, shopParamsSchema, subscriptionReference } from "@/lib/validations/shop";
import { editShopValues, shopCountries } from "@/services/shops/form";
import { listShopPayments, openingConditions, readMyShop } from "@/services/shops/read";
import { subscriptionsOpen } from "@/services/subscriptions/checkout";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "dashboard.shops" });
  return { title: t("managePageTitle"), description: t("manageDescription") };
}

export default async function ManageShopPage({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/dashboard", locale);
  const parsed = shopParamsSchema.safeParse({ id: (await params).id });
  const shop = parsed.success ? await readMyShop(user.id, parsed.data.id) : null;
  if (!shop) notFound();

  const query = await searchParams;
  const { page } = shopPageSchema.parse(query);
  const returned = subscriptionReference.safeParse(query.paiement);
  const [history, countries, conditions] = await Promise.all([
    listShopPayments(shop.id, page),
    shopCountries(locale),
    openingConditions(user.id),
  ]);

  return (
    <ShopScreen
      shop={shop}
      payments={history.payments}
      hasMore={history.hasMore}
      page={page}
      countries={countries}
      initial={editShopValues(shop)}
      subscriptionsOpen={subscriptionsOpen()}
      approvedTree={conditions.approvedTree}
      returned={returned.success ? returned.data : null}
    />
  );
}
