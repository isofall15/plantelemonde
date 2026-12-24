import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { NewShopScreen } from "@/components/dashboard/new-shop-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { newShopValues, shopCountries } from "@/services/shops/form";
import { openingConditions } from "@/services/shops/read";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "dashboard.shops" });
  return { title: t("newPageTitle"), description: t("newDescription") };
}

export default async function NewShopPage({ params }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/dashboard", locale);
  const [conditions, countries, initial] = await Promise.all([
    openingConditions(user.id),
    shopCountries(locale),
    newShopValues(user.id),
  ]);

  return <NewShopScreen conditions={conditions} countries={countries} initial={initial} />;
}
