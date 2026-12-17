// Comment un arbre se dit à l'écran, à partir des listes chargées dans la langue de la page.

import { formatDate } from "@/lib/utils/format";

type Named = { name: string };

export function treeLabel(
  types: readonly (Named & { id: number })[],
  id: number,
  other: string | null,
  fallback: string,
): string {
  return other ?? types.find((type) => type.id === id)?.name ?? fallback;
}

/** « Kafountine, Sénégal », ou le pays seul. Sans la liste des pays, le navigateur donne le nom. */
export function placeLabel(
  countries: readonly (Named & { code: string })[],
  code: string,
  city: string | null,
  locale: string,
): string {
  const country =
    countries.find((candidate) => candidate.code === code)?.name ??
    new Intl.DisplayNames([locale], { type: "region" }).of(code) ??
    code;
  return city ? `${city}, ${country}` : country;
}

/** « Kafountine, Sénégal · 12 décembre 2026 ». */
export function placeAndDate(place: string, date: string, locale: string): string {
  return `${place} · ${formatDate(date, locale)}`;
}
