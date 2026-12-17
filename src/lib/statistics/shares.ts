import { formatNumber } from "@/lib/utils/format";

const NO_BREAK_SPACE = "\u00a0";

/** Part de `value` dans `total`, entre 0 et 1. Sans total, la part est nulle. */
export function shareOf(value: number, total: number): number {
  if (total <= 0 || value <= 0) return 0;
  return Math.min(1, value / total);
}

/**
 * « 42 % ». L'arrondi ne fait mentir aucune des deux extrémités : une part réelle ne s'affiche pas
 * « 0 % », et une part incomplète ne s'affiche pas « 100 % ».
 */
export function formatShare(share: number, locale: string): string {
  const percent = (value: number) => formatNumber(value, locale, { style: "percent", maximumFractionDigits: 0 });
  if (share > 0 && share < 0.01) return `<${NO_BREAK_SPACE}${percent(0.01)}`;
  if (share < 1 && share >= 0.995) return percent(0.99);
  return percent(share);
}
