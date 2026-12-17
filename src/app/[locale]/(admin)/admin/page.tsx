import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { OverviewScreen } from "@/components/admin/overview-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { isAdmin } from "@/services/admin/access";
import { getAdminOverview } from "@/services/admin/overview";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "pages" });
  return { title: t("admin.title"), description: t("admin.description") };
}

export default async function AdminPage({ params }: Props) {
  const user = await guardPage("/admin", await initLocale(params));
  return <OverviewScreen overview={await getAdminOverview(user)} accounts={isAdmin(user)} />;
}
