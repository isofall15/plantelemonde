import { Eye, Footprints, Users } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { BarList } from "@/components/statistics/bar-list";
import { LineChart } from "@/components/statistics/line-chart";
import { StatCard } from "@/components/statistics/stat-card";
import { Card } from "@/components/ui/card";
import { UNKNOWN_COUNTRY, visitPeriods, type VisitPeriod } from "@/constants/visits";
import { countryName, formatDate, formatNumber } from "@/lib/utils/format";
import type { VisitShare, VisitStatistics } from "@/services/admin/visits";

import { AdminShell } from "./admin-shell";
import { FilterTabs } from "./list-parts";

type VisitsScreenProps = { statistics: VisitStatistics; period: VisitPeriod };

/** Une répartition : chaque ligne, son nombre et sa part du total. */
function Shares<K extends string>({
  title,
  items,
  total,
  name,
}: {
  title: string;
  items: VisitShare<K>[];
  total: number;
  name: (key: K) => string;
}) {
  const locale = useLocale();
  if (items.length === 0) return null;

  return (
    <Panel title={title}>
      <BarList
        label={title}
        // BarList appelle « trees » la quantité d'une ligne.
        items={items.map((item) => ({ key: item.key, label: name(item.key), trees: item.total }))}
        total={total}
        locale={locale}
      />
    </Panel>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-4 p-4">
      <h2 className="text-h3">{title}</h2>
      {children}
    </Card>
  );
}

/** Les visites du site public, en totaux : aucune ligne ne désigne une personne. */
export function VisitsScreen({ statistics, period }: VisitsScreenProps) {
  const t = useTranslations("admin.visits");
  const locale = useLocale();
  const { totals, days } = statistics;

  return (
    <AdminShell title={t("title")} current="visits" admin>
      <FilterTabs
        label={t("periodLabel")}
        items={visitPeriods.map((value) => ({
          href: { pathname: "/admin/frequentation" as const, query: { periode: value } },
          text: t("period", { days: value }),
          active: value === period,
        }))}
      />

      <dl className="grid grid-cols-3 gap-2 md:gap-4">
        <StatCard icon={Users} value={formatNumber(totals.visitors, locale)} label={t("visitors")} />
        <StatCard icon={Footprints} value={formatNumber(totals.visits, locale)} label={t("visits")} />
        <StatCard icon={Eye} value={formatNumber(totals.views, locale)} label={t("views")} />
      </dl>

      {totals.views === 0 ? (
        <p className="text-center text-body text-gray">{t("empty")}</p>
      ) : (
        <>
          <Panel title={t("daily")}>
            <LineChart
              id="visites"
              title={t("dailyChart")}
              points={days.map((day) => ({
                label: formatDate(day.day, locale, { day: "numeric", month: "short" }),
                value: day.visitors,
              }))}
              columns={{ period: t("day"), value: t("visitors") }}
              locale={locale}
            />
          </Panel>
          <Shares title={t("pages.title")} items={statistics.pages} total={totals.views} name={(key) => t(`pages.${key}`)} />
          <Shares title={t("sources.title")} items={statistics.sources} total={totals.visits} name={(key) => t(`sources.${key}`)} />
          <Shares
            title={t("countries.title")}
            items={statistics.countries}
            total={totals.visits}
            name={(code) => (code === UNKNOWN_COUNTRY ? t("countries.unknown") : countryName(code, locale))}
          />
          <Shares title={t("devices.title")} items={statistics.devices} total={totals.visits} name={(key) => t(`devices.${key}`)} />
        </>
      )}

      <p className="text-center text-caption text-gray">{t("note")}</p>
    </AdminShell>
  );
}
