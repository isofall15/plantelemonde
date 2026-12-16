import { hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";

import type { Locale } from "./locales";
import { routing } from "./routing";

/**
 * À appeler en tête de chaque layout et de chaque page publique, avant toute traduction.
 * Valide la langue de l'URL et la fournit à next-intl sans lire la requête,
 * ce qui conserve le rendu statique.
 */
export async function initLocale(params: Promise<{ locale: string }>): Promise<Locale> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  setRequestLocale(locale);
  return locale;
}
