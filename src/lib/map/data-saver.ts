// Mode économie de données : le choix du visiteur s'il en a fait un, sinon ce que dit sa connexion.

export const STORAGE_KEY = "plantelemonde.map.data-saver";

/** Ce que `navigator.connection` dit, là où le navigateur le propose. */
export type ConnectionInfo = { saveData?: boolean; effectiveType?: string };

export function isWeakConnection(connection: ConnectionInfo | null | undefined): boolean {
  if (!connection) return false;
  return connection.saveData === true || connection.effectiveType === "2g" || connection.effectiveType === "slow-2g";
}

type ReadableStorage = Pick<Storage, "getItem">;
type WritableStorage = Pick<Storage, "setItem">;

/** Le choix mémorisé, ou `null` s'il n'y en a pas. */
export function readChoice(storage: () => ReadableStorage): boolean | null {
  try {
    const value = storage().getItem(STORAGE_KEY);
    return value === "on" ? true : value === "off" ? false : null;
  } catch {
    // Stockage refusé (navigation privée, réglage du navigateur) : pas de choix mémorisé.
    return null;
  }
}

export function saveChoice(storage: () => WritableStorage, enabled: boolean): void {
  try {
    storage().setItem(STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // Stockage refusé : le choix vaudra pour cette visite seulement.
  }
}

export function dataSaverEnabled(choice: boolean | null, connection: ConnectionInfo | null | undefined): boolean {
  return choice ?? isWeakConnection(connection);
}
