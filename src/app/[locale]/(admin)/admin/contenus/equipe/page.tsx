import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { TeamScreen } from "@/components/admin/team-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { listTeamForAdmin } from "@/services/admin/content";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.content.team" });
  return { title: t("title"), description: t("description") };
}

export default async function TeamPage({ params }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/admin/contenus", locale);

  return <TeamScreen members={await listTeamForAdmin(user)} />;
}
