import type { PlantationStatus } from "@/lib/validations/plantation";

/**
 * Ce que la personne lit de l'état de son arbre. « À corriger » n'est pas un état de la base :
 * c'est un refus accompagné d'une demande de correction.
 */
export type DisplayStatus = PlantationStatus | "correction";

type State = { status: PlantationStatus; correction_requested_at: string | null };

export function displayStatus({ status, correction_requested_at }: State): DisplayStatus {
  return status === "rejected" && correction_requested_at ? "correction" : status;
}

/**
 * « Corriger et renvoyer » est proposé pour un arbre refusé, ou dont la correction est demandée.
 * Un signalement sans demande de correction attend la modération : le serveur refuse d'y toucher.
 */
export function canRevise({ status, correction_requested_at }: State): boolean {
  return status === "rejected" || (status === "flagged" && correction_requested_at !== null);
}

/** Un arbre approuvé est compté : il ne se supprime plus. */
export function canDelete({ status }: Pick<State, "status">): boolean {
  return status !== "approved";
}
