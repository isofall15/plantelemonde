import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ArticlesScreen } from "@/components/admin/articles-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { listArticlesForAdmin } from "@/services/admin/content";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.content.articles" });
  return { title: t("title"), description: t("description") };
}

export default async function ArticlesPage({ params }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/admin/contenus", locale);

  return <ArticlesScreen articles={await listArticlesForAdmin(user)} />;
}
