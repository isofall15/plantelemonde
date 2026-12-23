import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { headers } from "next/headers";

import { ResultScreen } from "@/components/donate/result-screen";
import { initLocale } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/current-user";
import { donationLookupSchema } from "@/lib/validations/donation";
import { followDonation } from "@/services/payments/read";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "donate.result" });
  return { title: t("pageTitle"), description: t("description"), robots: { index: false, follow: false } };
}

export default async function DonationReturnPage({ params, searchParams }: Props) {
  await initLocale(params);
  // Seuls la référence et le jeton sont lus : le reste de l'adresse n'a aucun effet.
  const query = donationLookupSchema.safeParse(await searchParams);
  const user = await getCurrentUser();
  const donation = query.success
    ? await followDonation({ txRef: query.data.ref, token: query.data.t, userId: user?.id ?? null }, await headers())
    : null;

  return <ResultScreen donation={donation} token={query.data?.t} />;
}
