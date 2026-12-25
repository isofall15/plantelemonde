import { features as currentFeatures, type Feature } from "@/constants/features";

/** Retire les entrées dont la fonctionnalité n'est pas activée. */
export function visibleEntries<L extends readonly { key: string; feature?: Feature }[]>(
  entries: L,
  features: Readonly<Record<Feature, boolean>> = currentFeatures,
): L[number][] {
  return (entries as readonly L[number][]).filter((entry) => !entry.feature || features[entry.feature]);
}

/**
 * Une entrée est active sur sa page et sur les pages rangées dessous.
 * L'accueil ne l'est que sur lui-même, sans quoi il le serait partout.
 */
export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
