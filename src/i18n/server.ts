import { hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";

import { defaultLocale, type Locale } from "./locales";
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

/**
 * Pour le seul layout des pages. Une adresse dont la première partie n'est pas une langue
 * (`/nimporte.php` échappe au proxy) garde la mise en page, en français : la page la refuse avec
 * `initLocale`, et la page « introuvable » est alors la nôtre.
 */
export async function layoutLocale(params: Promise<{ locale: string }>): Promise<Locale> {
  const { locale } = await params;
  const known = hasLocale(routing.locales, locale) ? locale : defaultLocale;

  setRequestLocale(known);
  return known;
}
