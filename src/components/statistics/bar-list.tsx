import { formatShare, shareOf } from "@/lib/statistics/shares";
import { formatNumber } from "@/lib/utils/format";

export type BarItem = {
  key: string | number;
  label: string;
  trees: number;
  /** Place dans un classement, affichée devant le nom. */
  rank?: number;
};

type BarListProps = {
  /** Ce que la liste répartit, pour les lecteurs d'écran. */
  label: string;
  items: readonly BarItem[];
  /** Le tout dont chaque ligne est une part. */
  total: number;
  locale: string;
};

/**
 * Répartition en barres horizontales, en CSS. Le nom, le nombre et la part sont écrits sur chaque
 * ligne : la barre ne fait que les illustrer, et aucune information ne tient à sa couleur.
 */
export function BarList({ label, items, total, locale }: BarListProps) {
  return (
    <ul aria-label={label} className="flex flex-col gap-4">
      {items.map((item) => {
        const share = shareOf(item.trees, total);
        // Une part réelle garde un bout de barre visible, si petite soit-elle.
        const percent = share > 0 ? Math.max(2, share * 100) : 0;
        const width = { inlineSize: `${percent}%` };
        return (
          <li key={item.key} className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="flex min-w-0 items-baseline gap-2">
                {item.rank !== undefined && (
                  <span className="min-w-6 shrink-0 text-caption text-gray tabular-nums">{formatNumber(item.rank, locale)}</span>
                )}
                <span className="min-w-0 text-body break-words">{item.label}</span>
              </span>
              <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                <span className="text-button">{formatNumber(item.trees, locale)}</span>
                <span className="min-w-12 text-end text-caption text-gray">{formatShare(share, locale)}</span>
              </span>
            </div>
            <div aria-hidden className="h-3 overflow-hidden rounded-full bg-primary-soft">
              <div className="h-full rounded-full bg-primary" style={width} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
