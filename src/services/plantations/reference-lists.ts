import "server-only";

// Listes proposées par le formulaire « Planter un arbre ». Publiques : lues sans session, et
// réduites à ce que l'écran affiche.

import type { Locale } from "@/i18n/locales";
import { countryCodeAt, type Coordinates } from "@/lib/geolocation/plantation-checks";
import { createPublicSupabase } from "@/lib/supabase/public";

import { fromDatabase } from "./errors";

export type TreeTypeOption = {
  id: number;
  name: string;
  /** Présent sur « Autre », qui demande d'écrire le nom de l'arbre. */
  other?: true;
};

export type CountryOption = { code: string; continent: string; name: string };

export type CountryList = {
  countries: CountryOption[];
  /** Nom de chaque continent, par code. */
  continents: Record<string, string>;
};

/** Bien au-dessus de ce que les référentiels contiennent : une borne, pas une pagination. */
const LIMIT = 500;

/** Le nom d'un référentiel (arbre, pays, continent) dans la langue demandée, en français à défaut. */
export function nameIn(names: unknown, locale: Locale): string {
  const all = names as Partial<Record<string, string>>;
  return all[locale] ?? all.fr ?? "";
}

/** Les types d'arbres proposés, dans l'ordre du référentiel, « Autre » en dernier. */
export async function listTreeTypeOptions(locale: Locale): Promise<TreeTypeOption[]> {
  const { data, error } = await createPublicSupabase()
    .from("tree_types")
    .select("id, names, is_other")
    .eq("is_active", true)
    .order("is_other")
    .order("sort_order")
    .order("id")
    .limit(LIMIT);
  if (error) throw fromDatabase(error);

  return data.map((row) => ({
    id: row.id,
    name: nameIn(row.names, locale),
    ...(row.is_other ? { other: true as const } : {}),
  }));
}

/** Les pays et leurs continents, les pays rangés par ordre alphabétique de la langue. */
export async function listCountryOptions(locale: Locale): Promise<CountryList> {
  const supabase = createPublicSupabase();
  const [countries, continents] = await Promise.all([
    supabase.from("countries").select("code, continent_code, names").limit(LIMIT),
    supabase.from("continents").select("code, names").limit(LIMIT),
  ]);
  if (countries.error) throw fromDatabase(countries.error);
  if (continents.error) throw fromDatabase(continents.error);

  const collator = new Intl.Collator(locale);
  return {
    countries: countries.data
      .map((row) => ({ code: row.code, continent: row.continent_code, name: nameIn(row.names, locale) }))
      .sort((left, right) => collator.compare(left.name, right.name)),
    continents: Object.fromEntries(continents.data.map((row) => [row.code, nameIn(row.names, locale)])),
  };
}

/**
 * Le pays où se trouve ce point, pour le proposer dans le formulaire. Calculé sur le serveur,
 * sans service extérieur (D-039) ; le point n'est ni enregistré ni journalisé.
 */
export function suggestCountry(point: Coordinates): { code: string | null } {
  return { code: countryCodeAt(point) };
}
