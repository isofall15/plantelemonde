/** Deux initiales au plus, à partir des deux premiers mots d'un nom. */
export function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    // Array.from respecte les caractères codés sur deux unités UTF-16.
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toLocaleUpperCase();
}
