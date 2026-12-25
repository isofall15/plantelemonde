import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { JournalScreen } from "@/components/admin/journal-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { auditSearchSchema } from "@/lib/validations/admin-tools";
import { listJournal } from "@/services/admin/journal";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.journal" });
  return { title: t("title"), description: t("description") };
}

export default async function JournalPage({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/admin/journal", locale);
  const search = auditSearchSchema.parse(await searchParams);

  return <JournalScreen page={await listJournal(user, search)} search={search} />;
}
