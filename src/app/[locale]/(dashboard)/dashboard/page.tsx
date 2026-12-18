import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { OverviewScreen } from "@/components/dashboard/overview-screen";
import { RememberPlanter } from "@/components/plantations/remember-planter";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { isStaff } from "@/services/admin/access";
import { getOverview } from "@/services/dashboard/overview";
import { getPlanter } from "@/services/plantations/planter";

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
  const [overview, planter] = await Promise.all([getOverview(user.id, locale), getPlanter(user.id)]);
  return (
    <>
      <OverviewScreen overview={overview} staff={isStaff(user)} />
      {/* On arrive ici après la connexion : le formulaire pourra ensuite servir sans réseau. */}
      <RememberPlanter userId={user.id} planter={planter} />
    </>
  );
}
