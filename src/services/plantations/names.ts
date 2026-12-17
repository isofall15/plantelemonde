import "server-only";

import type { Locale } from "@/i18n/locales";
import { createPublicSupabase } from "@/lib/supabase/public";

import { fromDatabase } from "./errors";
import { nameIn } from "./reference-lists";

export type Names = {
  trees: Map<number, { name: string; isOther: boolean }>;
  countries: Map<string, { name: string; continent: string }>;
  continents: Map<string, string>;
};

type Named = { tree_type_id?: number; country_code?: string | null };

/** Les noms d'arbres, de pays et de continents dont ces lignes ont besoin, dans une langue. */
export async function namesFor(rows: readonly Named[], locale: Locale): Promise<Names> {
  if (rows.length === 0) return { trees: new Map(), countries: new Map(), continents: new Map() };

  const supabase = createPublicSupabase();
  const treeIds = [...new Set(rows.flatMap((row) => (row.tree_type_id === undefined ? [] : [row.tree_type_id])))];
  const codes = [...new Set(rows.flatMap((row) => (row.country_code ? [row.country_code] : [])))];
  const [trees, countries, continents] = await Promise.all([
    supabase.from("tree_types").select("id, names, is_other").in("id", treeIds).limit(Math.max(treeIds.length, 1)),
    supabase.from("countries").select("code, continent_code, names").in("code", codes).limit(Math.max(codes.length, 1)),
    supabase.from("continents").select("code, names").limit(20),
  ]);
  if (trees.error) throw fromDatabase(trees.error);
  if (countries.error) throw fromDatabase(countries.error);
  if (continents.error) throw fromDatabase(continents.error);

  return {
    trees: new Map(trees.data.map((row) => [row.id, { name: nameIn(row.names, locale), isOther: row.is_other }])),
    countries: new Map(
      countries.data.map((row) => [row.code, { name: nameIn(row.names, locale), continent: row.continent_code }]),
    ),
    continents: new Map(continents.data.map((row) => [row.code, nameIn(row.names, locale)])),
  };
}
