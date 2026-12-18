// Ce que l'on sait de la connexion, pour ne pas dépenser le forfait de la personne.

type Connection = { saveData?: boolean; effectiveType?: string };

const connectionOf = (source: Navigator) => (source as Navigator & { connection?: Connection }).connection;

/** Vrai quand rien ne doit être téléchargé sans avoir été demandé. */
export function savesData(source: Navigator = navigator): boolean {
  const connection = connectionOf(source);
  return connection?.saveData === true || /(?:^|-)2g$/.test(connection?.effectiveType ?? "");
}
