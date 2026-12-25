import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ArticleView } from "@/components/content/article-screen";
import { initLocale } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo/metadata";
import { getArticle } from "@/services/content/read";

export const revalidate = 300;

// Préparées à la première visite : les articles s'écrivent après la mise en ligne.
export function generateStaticParams() {
  return [];
}

type Props = PageProps<"/[locale]/actualites/[slug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const { slug } = await params;
  const article = await getArticle(locale, slug);
  if (!article) return {};
  return pageMetadata(locale, {
    href: { pathname: "/actualites/[slug]", params: { slug } },
    title: article.title,
    description: article.summary,
  });
}

export default async function ArticlePage({ params }: Props) {
  const locale = await initLocale(params);
  const article = await getArticle(locale, (await params).slug);
  if (!article) notFound();

  return <ArticleView article={article} />;
}
