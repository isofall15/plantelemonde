import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { QueueScreen } from "@/components/admin/queue-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { queueDoneSchema, queueSearchSchema } from "@/lib/validations/admin";
import { isAdmin } from "@/services/admin/access";
import { listQueue } from "@/services/admin/queue";
import { listCountryOptions, listTreeTypeOptions } from "@/services/plantations/reference-lists";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin" });
  return { title: t("queue.title"), description: t("queue.description") };
}

export default async function QueuePage({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/admin", locale);
  const raw = await searchParams;
  const search = queueSearchSchema.parse(raw);
  const [page, { countries }, treeTypes] = await Promise.all([
    listQueue(user, search, locale),
    listCountryOptions(locale),
    listTreeTypeOptions(locale),
  ]);

  return (
    <QueueScreen
      page={page}
      search={search}
      countries={countries}
      treeTypes={treeTypes}
      done={queueDoneSchema.parse(raw.fait)}
      accounts={isAdmin(user)}
    />
  );
}
