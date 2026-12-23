import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { ReceiptScreen } from "@/components/donate/receipt-screen";
import { initLocale } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/current-user";
import { donationLookupSchema } from "@/lib/validations/donation";
import { readDonation } from "@/services/payments/read";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "donate.receipt" });
  return { title: t("pageTitle"), description: t("description"), robots: { index: false, follow: false } };
}

export default async function ReceiptPage({ params, searchParams }: Props) {
  await initLocale(params);
  const query = donationLookupSchema.safeParse(await searchParams);
  if (!query.success) notFound();

  const user = await getCurrentUser();
  const donation = await readDonation({ txRef: query.data.ref, token: query.data.t, userId: user?.id ?? null });
  if (!donation?.receipt) notFound();

  return <ReceiptScreen donation={{ ...donation, receipt: donation.receipt }} />;
}
