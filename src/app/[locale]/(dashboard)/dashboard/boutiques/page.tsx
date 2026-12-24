import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ShopsScreen } from "@/components/dashboard/shops-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { listMyShops } from "@/services/shops/read";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "dashboard.shops" });
  return { title: t("pageTitle"), description: t("description") };
}

export default async function ShopsPage({ params }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/dashboard", locale);

  return <ShopsScreen shops={await listMyShops(user.id)} />;
}
