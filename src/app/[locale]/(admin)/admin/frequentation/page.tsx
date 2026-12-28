import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { VisitsScreen } from "@/components/admin/visits-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { visitSearchSchema } from "@/lib/validations/visits";
import { getVisitStatistics } from "@/services/admin/visits";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.visits" });
  return { title: t("title"), description: t("description") };
}

export default async function VisitsPage({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/admin/frequentation", locale);
  const { periode } = visitSearchSchema.parse(await searchParams);

  return <VisitsScreen statistics={await getVisitStatistics(user, periode)} period={periode} />;
}
