import { ArrowLeft, ArrowRight, Newspaper } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { PageIcon } from "@/components/layout/page-icon";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/utils/format";
import type { NewsPage } from "@/services/content/read";

const pageHref = (page: number) =>
  page <= 1 ? ("/actualites" as const) : ({ pathname: "/actualites/page/[page]", params: { page: String(page) } } as const);

/** Les actualités publiées, les plus récentes d'abord. */
export function NewsScreen({ news }: { news: NewsPage | null }) {
  const t = useTranslations("news");
  const locale = useLocale();

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className="container-page flex flex-1 flex-col items-center gap-8 py-10 outline-none motion-safe:animate-rise">
        <div className="flex max-w-2xl flex-col items-center gap-4 text-center">
          <PageIcon icon={Newspaper} />
          <h1 className="text-h1">{t("title")}</h1>
          <p className="text-h3 text-primary text-balance">{t("lead")}</p>
        </div>

        {news === null ? (
          <p className="text-body text-gray">{t("unavailable")}</p>
        ) : news.items.length === 0 ? (
          <p className="text-body text-gray">{t("empty")}</p>
        ) : (
          <ul className="flex w-full max-w-2xl flex-col gap-4">
            {news.items.map((item) => (
              <li key={item.slug}>
                <Card className="flex flex-col gap-2 p-5">
                  <time dateTime={item.publishedAt} className="text-caption text-gray">
                    {formatDate(item.publishedAt, locale)}
                  </time>
                  <h2 className="text-h3 break-words">
                    <Link href={{ pathname: "/actualites/[slug]", params: { slug: item.slug } }} prefetch={false}>
                      {item.title}
                    </Link>
                  </h2>
                  <p className="text-body break-words">{item.summary}</p>
                </Card>
              </li>
            ))}
          </ul>
        )}

        {news && (news.more || news.page > 1) && (
          <nav aria-label={t("pages")} className="flex flex-wrap justify-center gap-3">
            {news.page > 1 && (
              <Link href={pageHref(news.page - 1)} prefetch={false} className={buttonVariants({ variant: "secondary" })}>
                <ArrowLeft aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
                {t("newer")}
              </Link>
            )}
            {news.more && (
              <Link href={pageHref(news.page + 1)} prefetch={false} className={buttonVariants({ variant: "secondary" })}>
                {t("older")}
                <ArrowRight aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
              </Link>
            )}
          </nav>
        )}
      </main>
    </div>
  );
}
