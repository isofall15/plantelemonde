// La base IndexedDB de l'appareil : les files des arbres et des messages à envoyer, et la personne
// connue. Elle est lue par les pages et par le Service Worker. Elle ne contient aucun jeton.

export const DATABASE_NAME = "ptm-offline";

/** Les trois premiers sont de cette base, les deux derniers de celle des clés de messagerie. */
export type StoreName = "outbox" | "identity" | "messages" | "identities" | "peers";

/**
 * Une migration par version : la n-ième fait passer de n à n + 1. Ne jamais modifier une migration
 * livrée, en ajouter une : des téléphones gardent une ancienne base avec des arbres dedans.
 */
export type Migration = (database: IDBDatabase, transaction: IDBTransaction) => void;

export const migrations: readonly Migration[] = [
  (database) => {
    database.createObjectStore("outbox", { keyPath: "clientId" });
    database.createObjectStore("identity");
  },
  (database) => void database.createObjectStore("messages", { keyPath: "clientId" }),
];

export type DatabaseOptions = {
  factory?: IDBFactory;
  name?: string;
  steps?: readonly Migration[];
};

export function openDatabase({
  factory = indexedDB,
  name = DATABASE_NAME,
  steps = migrations,
}: DatabaseOptions = {}): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(name, steps.length);
    request.onupgradeneeded = (event) => {
      for (const migrate of steps.slice(event.oldVersion)) migrate(request.result, request.transaction!);
    };
    request.onsuccess = () => {
      const database = request.result;
      // Une version plus récente s'ouvre ailleurs : lui céder la place au lieu de la bloquer.
      database.onversionchange = () => database.close();
      resolve(database);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("IndexedDB bloquée par un autre onglet"));
  });
}

/** Une opération sur un magasin, rendue quand elle est écrite pour de bon. */
export async function withStore<T>(
  name: StoreName,
  mode: IDBTransactionMode,
  operate: (store: IDBObjectStore) => IDBRequest<T>,
  options: DatabaseOptions = {},
): Promise<T> {
  const database = await openDatabase(options);
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(name, mode);
      const request = operate(transaction.objectStore(name));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? request.error);
    });
  } finally {
    database.close();
  }
}

/** Efface toute la base : à la déconnexion. */
export function deleteDatabase({ factory = indexedDB, name = DATABASE_NAME }: DatabaseOptions = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = factory.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    // Un autre onglet la tient encore ouverte : elle sera effacée dès qu'il la ferme.
    request.onblocked = () => resolve();
  });
}
