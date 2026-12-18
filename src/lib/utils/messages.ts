type Tree = { [key: string]: unknown };

const isTree = (value: unknown): value is Tree =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Un espace de noms entier (`plant`) ou l'une de ses parties (`offline.install`). */
export type MessagePath<T> = (keyof T & string) | `${keyof T & string}.${string}`;

/** Ne garde que ce qui est demandé : c'est ce qui sera envoyé au navigateur. */
export function pickNamespaces<T extends object>(messages: T, paths: readonly MessagePath<T>[]): Partial<T> {
  const picked: Tree = {};
  for (const path of paths) {
    const [name = path, part] = path.split(".");
    const whole = (messages as Tree)[name] as Tree;
    picked[name] = part === undefined ? whole : { ...(picked[name] as Tree | undefined), [part]: whole[part] };
  }
  return picked as Partial<T>;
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
