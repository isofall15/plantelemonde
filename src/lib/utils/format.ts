const NO_BREAK_SPACE = " ";

// Selon sa version d'ICU, `Intl` sépare les milliers en français par une espace insécable
// (U+00A0) ou par une espace fine insécable (U+202F). On fixe U+00A0, la forme retenue par
// le projet : le serveur et le navigateur produisent ainsi le même texte.
const normalizeSpaces = (text: string) => text.replaceAll(" ", NO_BREAK_SPACE);

export function formatNumber(value: number, locale: string, options?: Intl.NumberFormatOptions): string {
  return normalizeSpaces(new Intl.NumberFormat(locale, options).format(value));
}

/** `currency` est un code ISO 4217 : « XOF », « EUR », « USD »… */
export function formatCurrency(amount: number, currency: string, locale: string): string {
  return formatNumber(amount, locale, { style: "currency", currency });
}

/**
 * Par défaut : date longue (« 16 décembre 2026 »), en UTC pour ne pas dépendre
 * du fuseau de la machine. Un autre fuseau se passe avec `timeZone`.
 */
export function formatDate(
  date: Date | number | string,
  locale: string,
  options: Intl.DateTimeFormatOptions = {},
): string {
  const { timeZone = "UTC", ...fields } = options;
  const format = Object.keys(fields).length > 0 ? fields : { dateStyle: "long" as const };

  return normalizeSpaces(new Intl.DateTimeFormat(locale, { ...format, timeZone }).format(new Date(date)));
}

/** Poids d'un fichier : « 280 ko », « 4,2 Mo ». */
export function formatBytes(bytes: number, locale: string): string {
  const megabytes = bytes / (1024 * 1024);
  return megabytes >= 1
    ? formatNumber(megabytes, locale, { style: "unit", unit: "megabyte", maximumFractionDigits: 1 })
    : formatNumber(Math.max(1, Math.round(bytes / 1024)), locale, { style: "unit", unit: "kilobyte" });
}

export type LanguageOption<L extends string = string> = { locale: L; label: string };

/** Liste de langues, chacune nommée en toutes lettres dans sa propre langue : « Français », « English ». */
export function listLanguages<L extends string>(locales: readonly L[]): LanguageOption<L>[] {
  return locales.map((locale) => {
    const name = new Intl.DisplayNames([locale], { type: "language" }).of(locale) ?? locale;
    return { locale, label: name.charAt(0).toLocaleUpperCase(locale) + name.slice(1) };
  });
}

/** Le nom d'un pays dans la langue de la page, d'après son code ISO. */
export function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
  } catch {
    // Un code que `Intl` ne sait pas lire s'affiche tel quel : la page ne tombe pas pour un nom de pays.
    return code;
  }
}
