import { ArrowLeft } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Card } from "@/components/ui/card";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/utils/format";
import type { Article } from "@/services/content/read";

import { Blocks } from "./blocks";

export function ArticleView({ article }: { article: Article }) {
  const t = useTranslations("news");
  const locale = useLocale();

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className="container-page flex flex-1 flex-col items-center gap-6 py-10 outline-none motion-safe:animate-rise">
        <article className="flex w-full max-w-2xl flex-col gap-4">
          <time dateTime={article.publishedAt} className="text-caption text-gray">
            {formatDate(article.publishedAt, locale)}
          </time>
          <h1 className="text-h1 break-words">{article.title}</h1>
          <p className="text-h3 text-primary text-balance">{article.summary}</p>
          <Card className="p-5 md:p-6">
            <Blocks blocks={article.body} />
          </Card>
        </article>
        <Link href="/actualites" prefetch={false} className="inline-flex min-h-12 items-center gap-2">
          <ArrowLeft aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
          {t("all")}
        </Link>
      </main>
    </div>
  );
}
