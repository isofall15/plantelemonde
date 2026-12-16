type Tree = { [key: string]: unknown };

const isTree = (value: unknown): value is Tree =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Ne garde que les espaces de noms demandés : c'est ce qui sera envoyé au navigateur. */
export function pickNamespaces<T extends object, K extends keyof T>(
  messages: T,
  namespaces: readonly K[],
): Pick<T, K> {
  return Object.fromEntries(namespaces.map((name) => [name, messages[name]])) as Pick<T, K>;
}

/**
 * Complète une traduction partielle avec les messages de référence, clé par clé.
 * Aucun des deux objets n'est modifié.
 */
export function withFallback<T extends object>(reference: T, partial: object): T {
  const merged: Tree = { ...(reference as Tree) };

  for (const [key, value] of Object.entries(partial)) {
    const base = merged[key];
    merged[key] = isTree(base) && isTree(value) ? withFallback(base, value) : value;
  }

  return merged as T;
}
