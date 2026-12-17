import { areaPath, axisMax, linePath, plot } from "@/lib/statistics/scale";
import { formatNumber } from "@/lib/utils/format";

const WIDTH = 100;
const HEIGHT = 40;
const GRID = `M0 0H${WIDTH}M0 ${HEIGHT / 2}H${WIDTH}M0 ${HEIGHT}H${WIDTH}`;
const VIEW_BOX = `0 0 ${WIDTH} ${HEIGHT}`;

type LineChartProps = {
  /** Unique dans la page : relie le dessin à sa description. */
  id: string;
  /** Ce que la courbe montre, en une phrase. */
  title: string;
  points: readonly { label: string; value: number }[];
  /** En-têtes du tableau lu par les lecteurs d'écran. */
  columns: { period: string; value: string };
  locale: string;
};

/**
 * Courbe en SVG, rendue par le serveur. Les textes restent en HTML, à la taille de la page ; le
 * dessin s'étire seul. Toutes les valeurs sont dans un tableau, pour les lecteurs d'écran.
 */
export function LineChart({ id, title, points, columns, locale }: LineChartProps) {
  const values = points.map((point) => point.value);
  const max = axisMax(Math.max(0, ...values));
  const plotted = plot(values, max, WIDTH, HEIGHT);
  const titleId = [id, "titre"].join("-");

  return (
    <figure className="flex flex-col gap-2">
      <div className="flex items-stretch gap-2">
        <div aria-hidden className="flex min-w-8 flex-col justify-between text-end text-caption text-gray tabular-nums">
          <span>{formatNumber(max, locale)}</span>
          <span>{formatNumber(0, locale)}</span>
        </div>
        <svg
          role="img"
          aria-labelledby={titleId}
          viewBox={VIEW_BOX}
          preserveAspectRatio="none"
          className="my-2 h-40 min-w-0 flex-1 overflow-visible rtl:-scale-x-100"
        >
          <title id={titleId}>{title}</title>
          <path d={GRID} fill="none" className="stroke-border" vectorEffect="non-scaling-stroke" />
          <path d={areaPath(plotted, HEIGHT)} className="fill-primary-soft" />
          <path
            d={linePath(plotted)}
            fill="none"
            className="stroke-primary"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
      <div aria-hidden className="flex justify-between gap-2 ps-10 text-caption text-gray">
        <span>{points[0]?.label}</span>
        <span>{points.at(-1)?.label}</span>
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">{columns.period}</th>
            <th scope="col">{columns.value}</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.label}>
              <th scope="row">{point.label}</th>
              <td>{formatNumber(point.value, locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
