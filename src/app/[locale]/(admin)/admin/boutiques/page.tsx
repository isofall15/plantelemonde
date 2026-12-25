import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ShopsScreen } from "@/components/admin/shops-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { shopSearchSchema } from "@/lib/validations/admin-tools";
import { isAdmin } from "@/services/admin/access";
import { listShops } from "@/services/admin/shops";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.shops" });
  return { title: t("title"), description: t("description") };
}

export default async function AdminShopsPage({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/admin", locale);
  const search = shopSearchSchema.parse(await searchParams);

  return <ShopsScreen page={await listShops(user, search, locale)} state={search.etat} admin={isAdmin(user)} />;
}
