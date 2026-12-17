import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { AccountsScreen } from "@/components/admin/accounts-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { accountSearchSchema } from "@/lib/validations/admin";
import { listAccounts } from "@/services/admin/accounts";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin" });
  return { title: t("accounts.title"), description: t("accounts.description") };
}

export default async function AccountsPage({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/admin/utilisateurs", locale);
  const search = accountSearchSchema.parse(await searchParams);
  return <AccountsScreen page={await listAccounts(user, search, locale)} search={search} />;
}
