import { RETRY_BASE_MS, RETRY_MAX_MS } from "@/constants/offline";

/** Attente avant le prochain essai : elle double à chaque échec, avec une part de hasard. */
export function backoffDelay(attempts: number, random: () => number = Math.random): number {
  const ceiling = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1));
  // Le hasard évite que tous les téléphones d'un village repartent à la même seconde.
  return Math.round(ceiling / 2 + random() * (ceiling / 2));
}
