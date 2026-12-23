import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DonationsScreen } from "@/components/dashboard/donations-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { donationPageSchema } from "@/lib/validations/donation";
import { listMyDonations } from "@/services/payments/read";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "dashboard.donations" });
  return { title: t("pageTitle"), description: t("description") };
}

export default async function DonationsPage({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/dashboard", locale);
  const { page } = donationPageSchema.parse(await searchParams);

  return <DonationsScreen donations={await listMyDonations(user.id, page)} page={page} />;
}
