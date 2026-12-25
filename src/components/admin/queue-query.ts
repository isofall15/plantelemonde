import type { QueueSearch } from "@/lib/validations/admin";

/**
 * Ce qu'il faut mettre dans une adresse pour garder l'état et les filtres de la file, sans la
 * page en cours : de la liste à une fiche, d'une fiche à sa voisine, puis retour à la liste.
 */
export function queueQuery({ statut, pays, arbre, verifier, depuis, jusqua, ville, planteur }: QueueSearch): Record<string, string> {
  return {
    ...(depuis ? { depuis } : {}),
    ...(jusqua ? { jusqua } : {}),
    ...(ville ? { ville } : {}),
    ...(planteur ? { planteur } : {}),
    ...(statut !== "pending" ? { statut } : {}),
    ...(pays ? { pays } : {}),
    ...(arbre !== undefined ? { arbre: String(arbre) } : {}),
    ...(verifier ? { verifier } : {}),
  };
}
