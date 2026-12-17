import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { TreeScreen } from "@/components/dashboard/tree-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { getPlantationDetails } from "@/services/dashboard/plantations";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "dashboard" });
  return { title: t("tree.title"), description: t("tree.description") };
}

export default async function TreePage({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/dashboard", locale);
  const plantation = await getPlantationDetails(user.id, (await params).id, locale);
  if (!plantation) notFound();
  return <TreeScreen plantation={plantation} resent={(await searchParams).etat === "renvoye"} />;
}
