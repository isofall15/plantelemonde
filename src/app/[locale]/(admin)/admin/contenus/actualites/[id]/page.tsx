import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { z } from "zod";

import { ArticleScreen } from "@/components/admin/article-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { getArticleForEdit } from "@/services/admin/content";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.content.articles" });
  return { title: t("title"), description: t("description") };
}

export default async function ArticlePage({ params }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/admin/contenus", locale);
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const article = await getArticleForEdit(user, id.data);
  if (!article) notFound();

  return <ArticleScreen article={{ ...article, id: id.data }} />;
}
