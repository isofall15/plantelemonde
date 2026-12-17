import { useLocale, useTranslations } from "next-intl";

import { periodLabel, periods, type Period } from "@/lib/statistics/periods";
import { cn } from "@/lib/utils/cn";
import { formatNumber } from "@/lib/utils/format";
import type { StatisticsView } from "@/services/statistics/read";

import { LineChart } from "./line-chart";

// Le panneau de la période cochée s'affiche, en CSS seul. Les classes sont écrites en entier :
// Tailwind ne voit pas celles qu'on assemble.
const panels: Record<Period, string> = {
  day: "hidden group-has-[input[value=day]:checked]/period:flex",
  week: "hidden group-has-[input[value=week]:checked]/period:flex",
  month: "hidden group-has-[input[value=month]:checked]/period:flex",
};

const choice =
  "flex min-h-12 cursor-pointer items-center justify-center rounded-md px-1 text-center text-caption font-medium text-primary transition-colors " +
  "has-checked:bg-primary has-checked:text-surface " +
  "has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary has-focus-visible:outline-solid";

/** Les arbres plantés dans le temps. Le choix de la période ne demande ni JavaScript ni rechargement. */
export function Evolution({ series }: { series: StatisticsView["series"] }) {
  const t = useTranslations("stats.evolution");
  const locale = useLocale();

  return (
    <fieldset className="group/period flex min-w-0 flex-col gap-4">
      <legend className="sr-only">{t("legend")}</legend>
      <div className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-surface p-1">
        {periods.map((period) => (
          <label key={period} className={choice}>
            <input type="radio" name="periode" value={period} defaultChecked={period === "day"} className="sr-only" />
            {t(`periods.${period}`)}
          </label>
        ))}
      </div>
      {periods.map((period) => {
        const points = series[period];
        const total = points.reduce((sum, point) => sum + point.trees, 0);
        return (
          <div key={period} data-period={period} className={cn(panels[period], "flex-col gap-3")}>
            <LineChart
              id={["evolution", period].join("-")}
              title={t(`charts.${period}`)}
              points={points.map((point) => ({ label: periodLabel(point.start, period, locale), value: point.trees }))}
              columns={{ period: t(`columns.${period}`), value: t("columns.trees") }}
              locale={locale}
            />
            <p className="self-center text-center text-caption text-gray">
              {t("total", { count: total, total: formatNumber(total, locale) })}
            </p>
          </div>
        );
      })}
    </fieldset>
  );
}
