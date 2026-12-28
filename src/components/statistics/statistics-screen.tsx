import { ArrowRight, CalendarDays, ChartColumn, CloudOff, Globe, Sprout, Users } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { PageIcon } from "@/components/layout/page-icon";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { Link } from "@/i18n/navigation";
import type { PodiumPlanter } from "@/lib/statistics/podium";
import { formatNumber } from "@/lib/utils/format";
import type { StatisticsView } from "@/services/statistics/read";

import { AnimatedCounter } from "./animated-counter";
import { BarList, type BarItem } from "./bar-list";
import { Evolution } from "./evolution";
import { Podium } from "./podium";
import { StatCard } from "./stat-card";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <h2 id={id} className="text-h3">
        {title}
      </h2>
      <Card className="p-4 md:p-6">{children}</Card>
    </section>
  );
}

function ApprovedOnly() {
  const t = useTranslations("stats");
  return (
    <Alert variant="info" title={t("approvedOnly")}>
      <p>{t("approvedOnlyDetail")}</p>
    </Alert>
  );
}

type FiguresProps = { statistics: StatisticsView; podium: PodiumPlanter[] | null; live: boolean };

function Figures({ statistics, podium, live }: FiguresProps) {
  const t = useTranslations("stats");
  const locale = useLocale();
  const { summary } = statistics;

  const listed = statistics.species.reduce((sum, species) => sum + species.trees, 0);
  const species: BarItem[] = statistics.species.map(({ id, name, trees }) => ({ key: id, label: name, trees }));
  if (summary.trees > listed) species.push({ key: "rest", label: t("species.rest"), trees: summary.trees - listed });

  return (
    <>
      <Card className="flex flex-col items-center gap-2 px-4 py-8 text-center" data-world-counter>
        <span aria-hidden className="flex size-16 items-center justify-center rounded-full bg-primary-soft text-primary">
          <Sprout className="size-9" />
        </span>
        <p className="text-h1 text-primary">
          <AnimatedCounter value={summary.trees} locale={locale} source={live ? "/api/statistics/summary" : undefined} />
        </p>
        <p className="text-h3">{t("trees", { count: summary.trees })}</p>
      </Card>

      <ApprovedOnly />

      <section aria-labelledby="chiffres-cles">
        <h2 id="chiffres-cles" className="sr-only">
          {t("keyFigures")}
        </h2>
        <dl className="grid grid-cols-3 gap-2 md:gap-4">
          <StatCard icon={Users} value={formatNumber(summary.planters, locale)} label={t("planters", { count: summary.planters })} />
          <StatCard icon={CalendarDays} value={formatNumber(summary.week, locale)} label={t("week")} />
          <StatCard icon={Globe} value={formatNumber(summary.countries, locale)} label={t("countries", { count: summary.countries })} />
        </dl>
      </section>

      {podium && <Podium planters={podium} live={live} />}

      <Section id="evolution" title={t("evolution.title")}>
        <Evolution series={statistics.series} />
      </Section>

      <div className="grid items-start gap-8 lg:grid-cols-2">
        <Section id="par-pays" title={t("byCountry.title")}>
          <div className="flex flex-col gap-6">
            <BarList
              label={t("byCountry.title")}
              items={statistics.countries.map(({ code, name, trees, rank }) => ({ key: code, label: name, trees, rank }))}
              total={summary.trees}
              locale={locale}
            />
            {summary.countries > statistics.countries.length && (
              <Link
                href={{ pathname: "/statistiques/pays/[page]", params: { page: "1" } }}
                prefetch={false}
                className={buttonVariants({ variant: "secondary" })}
              >
                {t("byCountry.all")}
                <ArrowRight aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
              </Link>
            )}
          </div>
        </Section>
        <div className="flex min-w-0 flex-col gap-8">
          <Section id="par-continent" title={t("continents.title")}>
            <BarList
              label={t("continents.title")}
              items={statistics.continents.map(({ code, name, trees }) => ({ key: code, label: name, trees }))}
              total={summary.trees}
              locale={locale}
            />
          </Section>
          <Section id="par-espece" title={t("species.title")}>
            <BarList label={t("species.title")} items={species} total={summary.trees} locale={locale} />
          </Section>
        </div>
      </div>
    </>
  );
}

function Nothing({ unavailable }: { unavailable: boolean }) {
  const t = useTranslations("stats");
  return (
    <>
      <Card className="py-10">
        {unavailable ? (
          <EmptyState icon={CloudOff} title={t("unavailable.title")} description={t("unavailable.description")} />
        ) : (
          <EmptyState
            icon={Sprout}
            title={t("empty.title")}
            description={t("empty.description")}
            action={
              <Link href="/planter" prefetch={false} className={buttonVariants({ size: "lg" })}>
                {t("empty.action")}
              </Link>
            }
          />
        )}
      </Card>
      <ApprovedOnly />
    </>
  );
}

type StatisticsScreenProps = {
  /** `null` : les chiffres n'ont pas pu être lus. Ce n'est pas la même chose que zéro arbre. */
  statistics: StatisticsView | null;
  /** Les trois premiers planteurs ; `null` : pas de podium. */
  podium?: PodiumPlanter[] | null;
  /** Le compteur et le podium se tiennent à jour tant que la page est ouverte. */
  live?: boolean;
};

/** La page des statistiques officielles. */
export function StatisticsScreen({ statistics, podium = null, live = false }: StatisticsScreenProps) {
  const pages = useTranslations("pages");

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="container-page flex flex-1 flex-col gap-8 py-12 outline-none motion-safe:animate-rise"
      >
        <div className="flex flex-col items-center gap-6 text-center">
          <PageIcon icon={ChartColumn} />
          <h1 className="text-h1">{pages("statistics.title")}</h1>
        </div>
        {statistics && statistics.summary.trees > 0 ? (
          <Figures statistics={statistics} podium={podium} live={live} />
        ) : (
          <Nothing unavailable={statistics === null} />
        )}
      </main>
      <div aria-hidden className="scenery" />
    </div>
  );
}
