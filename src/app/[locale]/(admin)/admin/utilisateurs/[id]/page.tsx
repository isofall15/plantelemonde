import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { AccountScreen } from "@/components/admin/account-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { getAccountDetails } from "@/services/admin/accounts";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin" });
  return { title: t("account.title"), description: t("account.description") };
}

export default async function AccountPage({ params }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/admin/utilisateurs", locale);
  const account = await getAccountDetails(user, (await params).id, locale);
  if (!account) notFound();
  return <AccountScreen account={account} />;
}
