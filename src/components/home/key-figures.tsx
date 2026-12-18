import { CalendarDays, Globe, Users } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { PageSection } from "@/components/layout/page-section";
import { StatCard } from "@/components/statistics/stat-card";
import { formatNumber } from "@/lib/utils/format";
import type { StatisticsSummary } from "@/services/statistics/read";

/** Les chiffres qui accompagnent le compteur : planteurs, pays, arbres de la semaine. */
export function KeyFigures({ summary }: { summary: StatisticsSummary | null }) {
  const t = useTranslations("home.figures");
  const locale = useLocale();

  return (
    <PageSection id="chiffres" title={t("title")} subtitle={t("subtitle")}>
      {summary === null ? (
        <p className="text-body text-gray">{t("unavailable")}</p>
      ) : (
        <dl className="grid w-full max-w-2xl grid-cols-3 gap-2 md:gap-4">
          <StatCard icon={Users} value={formatNumber(summary.planters, locale)} label={t("planters", { count: summary.planters })} />
          <StatCard icon={Globe} value={formatNumber(summary.countries, locale)} label={t("countries", { count: summary.countries })} />
          <StatCard icon={CalendarDays} value={formatNumber(summary.week, locale)} label={t("week")} />
        </dl>
      )}
    </PageSection>
  );
}
