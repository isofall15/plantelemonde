// Recherche d'un pays dans la liste déjà chargée, sans tenir compte des majuscules ni des accents.

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();

export const MIN_QUERY_LENGTH = 2;

/** Les pays dont le nom contient `query`, ceux qui commencent par lui d'abord. */
export function matchCountries<T extends { name: string }>(query: string, countries: readonly T[], limit = 5): T[] {
  const needle = fold(query.trim());
  if (needle.length < MIN_QUERY_LENGTH) return [];

  const first: T[] = [];
  const then: T[] = [];
  for (const country of countries) {
    const name = fold(country.name);
    if (name.startsWith(needle)) first.push(country);
    else if (name.includes(needle)) then.push(country);
  }
  return [...first, ...then].slice(0, limit);
}
