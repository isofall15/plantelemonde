import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { OverviewScreen } from "@/components/dashboard/overview-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { isStaff } from "@/services/admin/access";
import { getOverview } from "@/services/dashboard/overview";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "pages" });
  return { title: t("dashboard.title"), description: t("dashboard.description") };
}

export default async function DashboardPage({ params }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/dashboard", locale);
  return <OverviewScreen overview={await getOverview(user.id, locale)} staff={isStaff(user)} />;
}
