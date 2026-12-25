import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ArticleView } from "@/components/content/article-screen";
import { JsonLd } from "@/components/layout/json-ld";
import { shareCardPath, shareImage } from "@/constants/seo";
import type { Locale } from "@/i18n/locales";
import { initLocale } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo/metadata";
import { articleData } from "@/lib/seo/structured-data";
import { assetUrl, pageUrl } from "@/lib/seo/urls";
import { getArticle } from "@/services/content/read";

export const revalidate = 300;

// Préparées à la première visite : les articles s'écrivent après la mise en ligne.
export function generateStaticParams() {
  return [];
}

type Props = PageProps<"/[locale]/actualites/[slug]">;

const hrefOf = (slug: string) => ({ pathname: "/actualites/[slug]" as const, params: { slug } });
const imageOf = (slug: string, locale: Locale) => assetUrl(shareCardPath("article", slug, locale));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const { slug } = await params;
  const article = await getArticle(locale, slug);
  if (!article) return {};
  return pageMetadata(locale, {
    href: hrefOf(slug),
    title: article.title,
    description: article.summary,
    image: imageOf(slug, locale),
    imageSize: shareImage,
  });
}

export default async function ArticlePage({ params }: Props) {
  const locale = await initLocale(params);
  const article = await getArticle(locale, (await params).slug);
  if (!article) notFound();

  return (
    <>
      <JsonLd
        data={articleData({
          url: pageUrl(locale, hrefOf(article.slug)),
          headline: article.title,
          description: article.summary,
          publishedAt: article.publishedAt,
          image: imageOf(article.slug, locale),
          locale,
        })}
      />
      <ArticleView article={article} />
    </>
  );
}
