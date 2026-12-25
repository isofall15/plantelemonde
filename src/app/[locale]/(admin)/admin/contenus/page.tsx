import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ContentHubScreen } from "@/components/admin/content-hub-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.content" });
  return { title: t("title"), description: t("description") };
}

export default async function ContentPage({ params }: Props) {
  const locale = await initLocale(params);
  await guardPage("/admin/contenus", locale);

  return <ContentHubScreen />;
}
