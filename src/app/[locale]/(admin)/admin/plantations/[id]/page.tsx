import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { ReviewScreen } from "@/components/admin/review-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { queueSearchSchema } from "@/lib/validations/admin";
import { isAdmin } from "@/services/admin/access";
import { queueNeighbours } from "@/services/admin/queue";
import { getReviewDetails } from "@/services/admin/review";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin" });
  return { title: t("review.title"), description: t("review.description") };
}

export default async function ReviewPage({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/admin", locale);
  const details = await getReviewDetails(user, (await params).id, locale);
  if (!details) notFound();
  const search = queueSearchSchema.parse(await searchParams);

  return (
    <ReviewScreen
      details={details}
      search={search}
      neighbours={await queueNeighbours(user, search, details)}
      accounts={isAdmin(user)}
    />
  );
}
