import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PartnersScreen } from "@/components/admin/partners-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { listPartnersForAdmin } from "@/services/admin/partners";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.content.partners" });
  return { title: t("title"), description: t("description") };
}

export default async function AdminPartnersPage({ params }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/admin/contenus", locale);

  return <PartnersScreen partners={await listPartnersForAdmin(user)} />;
}
