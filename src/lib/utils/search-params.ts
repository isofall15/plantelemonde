/**
 * Convertit des paramètres de recherche en objet `query` pour un lien.
 * Un paramètre répété (`?espece=baobab&espece=manguier`) garde toutes ses valeurs.
 */
export function searchParamsToQuery(searchParams: URLSearchParams): Record<string, string | string[]> {
  return Object.fromEntries(
    [...new Set(searchParams.keys())].map((key) => {
      const values = searchParams.getAll(key);
      return [key, values.length === 1 ? (values[0] ?? "") : values];
    }),
  );
}
