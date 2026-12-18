// Ce que l'on sait de la connexion, pour ne pas dépenser le forfait de la personne.
import { isWeakConnection, readChoice, type ConnectionInfo } from "@/lib/utils/data-saver";

const connectionOf = (source: Navigator) => (source as Navigator & { connection?: ConnectionInfo }).connection;

/** Vrai quand rien ne doit être téléchargé sans avoir été demandé. */
export function savesData(source: Navigator = navigator): boolean {
  return readChoice(() => window.localStorage) === true || isWeakConnection(connectionOf(source));
}
