import { ArrowLeft, ArrowRight, CloudOff, Globe, Sprout } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { PageIcon } from "@/components/layout/page-icon";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { Link } from "@/i18n/navigation";
import type { CountryRanking } from "@/services/statistics/read";

import { BarList } from "./bar-list";

const pageLink = (page: number) => ({ pathname: "/statistiques/pays/[page]", params: { page: String(page) } }) as const;

function Pagination({ page, pages }: { page: number; pages: number }) {
  const t = useTranslations("stats.ranking");
  if (pages < 2) return null;

  return (
    <nav aria-label={t("pages")} className="grid grid-cols-2 items-center gap-2 sm:grid-cols-3">
      <p className="col-span-2 text-center text-caption text-gray sm:order-2 sm:col-span-1">{t("position", { page, pages })}</p>
      <span className="flex sm:order-1">
        {page > 1 && (
          <Link href={pageLink(page - 1)} prefetch={false} rel="prev" className={buttonVariants({ variant: "secondary" })}>
            <ArrowLeft aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
            {t("previous")}
          </Link>
        )}
      </span>
      <span className="flex justify-end sm:order-3">
        {page < pages && (
          <Link href={pageLink(page + 1)} prefetch={false} rel="next" className={buttonVariants({ variant: "secondary" })}>
            {t("next")}
            <ArrowRight aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
          </Link>
        )}
      </span>
    </nav>
  );
}

function Content({ ranking }: { ranking: CountryRanking | null }) {
  const t = useTranslations("stats");
  const locale = useLocale();

  const empty = (content: ReactNode) => <Card className="py-10">{content}</Card>;
  if (ranking === null) {
    return empty(<EmptyState icon={CloudOff} title={t("unavailable.title")} description={t("unavailable.description")} />);
  }
  if (ranking.trees === 0) {
    return empty(<EmptyState icon={Sprout} title={t("empty.title")} description={t("empty.description")} />);
  }
  if (ranking.rows.length === 0) {
    return empty(
      <EmptyState
        icon={Globe}
        title={t("ranking.missing.title")}
        action={
          <Link href={pageLink(1)} prefetch={false} className={buttonVariants()}>
            {t("ranking.missing.action")}
          </Link>
        }
      />,
    );
  }

  return (
    <>
      <Card className="p-4 md:p-6">
        <BarList
          label={t("ranking.title")}
          items={ranking.rows.map(({ code, name, trees, rank }) => ({ key: code, label: name, trees, rank }))}
          total={ranking.trees}
          locale={locale}
        />
      </Card>
      <Pagination page={ranking.page} pages={ranking.pages} />
    </>
  );
}

/** Le classement des pays, une page à la fois. */
export function CountriesScreen({ ranking }: { ranking: CountryRanking | null }) {
  const t = useTranslations("stats.ranking");

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="container-page flex w-full max-w-2xl flex-1 flex-col gap-6 py-12 outline-none motion-safe:animate-rise"
      >
        <div className="flex flex-col items-center gap-6 text-center">
          <PageIcon icon={Globe} />
          <h1 className="text-h1">{t("title")}</h1>
        </div>
        <div>
          <Link href="/statistiques" prefetch={false} className={buttonVariants({ variant: "ghost" })}>
            <ArrowLeft aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
            {t("back")}
          </Link>
        </div>
        <Content ranking={ranking} />
      </main>
      <div aria-hidden className="scenery" />
    </div>
  );
}
