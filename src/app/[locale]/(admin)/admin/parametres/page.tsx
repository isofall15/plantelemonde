import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { SettingsScreen } from "@/components/admin/settings-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { getSettingsForAdmin } from "@/services/admin/settings";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.settings" });
  return { title: t("title"), description: t("description") };
}

export default async function AdminSettingsPage({ params }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/admin/parametres", locale);

  return <SettingsScreen settings={await getSettingsForAdmin(user)} />;
}
