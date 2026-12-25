import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { FinancesScreen } from "@/components/admin/finances-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { financeSearchSchema } from "@/lib/validations/admin-tools";
import { listFinances } from "@/services/admin/finances";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.finances" });
  return { title: t("title"), description: t("description") };
}

export default async function FinancesPage({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/admin/finances", locale);
  const search = financeSearchSchema.parse(await searchParams);

  return <FinancesScreen page={await listFinances(user, search)} view={search.vue} />;
}
