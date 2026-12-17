import { formatDate } from "@/lib/utils/format";

export const periods = ["day", "week", "month"] as const;

export type Period = (typeof periods)[number];

/**
 * Étiquette d'un point de la courbe : « 16 déc. » pour un jour, ou pour une semaine qui commence ce
 * jour-là, et « déc. 2026 » pour un mois. `start` est une date ISO, lue en UTC.
 */
export function periodLabel(start: string, period: Period, locale: string): string {
  return formatDate(start, locale, period === "month" ? { month: "short", year: "numeric" } : { day: "numeric", month: "short" });
}
