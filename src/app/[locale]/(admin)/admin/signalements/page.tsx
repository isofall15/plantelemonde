import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { HandledReportsScreen, ReportsScreen } from "@/components/admin/reports-screen";
import { features } from "@/constants/features";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { reportSearchSchema } from "@/lib/validations/admin-tools";
import { isAdmin } from "@/services/admin/access";
import { listHandledReports, listReportQueue } from "@/services/admin/reports";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.reports" });
  return { title: t("title"), description: t("description") };
}

export default async function ReportsPage({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/admin", locale);
  if (!features.social) notFound();
  const { vue, suite } = reportSearchSchema.parse(await searchParams);
  if (vue === "traites") {
    return <HandledReportsScreen page={await listHandledReports(user, suite)} admin={isAdmin(user)} />;
  }

  return (
    <ReportsScreen
      queue={await listReportQueue(user, locale, suite, await headers())}
      later={suite !== undefined}
      admin={isAdmin(user)}
    />
  );
}
