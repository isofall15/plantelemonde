import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { NewsScreen } from "@/components/content/news-screen";
import { initLocale } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo/metadata";
import { newsPageSchema } from "@/lib/validations/content";
import { getNews } from "@/services/content/read";

export const revalidate = 300;

export function generateStaticParams() {
  return [];
}

type Props = PageProps<"/[locale]/actualites/page/[page]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const page = newsPageSchema.safeParse((await params).page);
  if (!page.success) return {};
  const t = await getTranslations({ locale, namespace: "news" });
  return pageMetadata(locale, {
    href: { pathname: "/actualites/page/[page]", params: { page: String(page.data) } },
    title: t("pageTitle", { page: page.data }),
    description: t("lead"),
  });
}

export default async function OlderNewsPage({ params }: Props) {
  const locale = await initLocale(params);
  const page = newsPageSchema.safeParse((await params).page);
  if (!page.success) notFound();
  const news = await getNews(locale, page.data);
  if (news && news.items.length === 0) notFound();

  return <NewsScreen news={news} />;
}
