// Les clés de messagerie gardées sur l'appareil, dans une base à part : la déconnexion efface les
// données hors ligne, mais pas elles, sinon chaque connexion redemanderait le code de secours. Une
// clé privée y est utilisable sans être relisible, et ne sert qu'avec la session de son compte.

import { withStore, type DatabaseOptions, type Migration } from "@/lib/offline/db";

export const KEY_DATABASE_NAME = "ptm-keys";

export const keyMigrations: readonly Migration[] = [
  (database) => {
    database.createObjectStore("identities", { keyPath: "keyId" });
    database.createObjectStore("peers", { keyPath: "pair" });
  },
];

export type DeviceIdentity = {
  keyId: string;
  userId: string;
  publicKey: string;
  privateKey: CryptoKey;
  /** Le code de secours, tant que la personne n'a pas dit l'avoir gardé. */
  pendingCode: string | null;
};

export function createKeyStore(options: Pick<DatabaseOptions, "factory"> = {}) {
  const database: DatabaseOptions = { ...options, name: KEY_DATABASE_NAME, steps: keyMigrations };

  const identities = () =>
    withStore<DeviceIdentity[]>("identities", "readonly", (store) => store.getAll(), database);

  return {
    /** Une clé de cette personne. Les anciennes restent : elles ouvrent les anciens messages. */
    async identity(userId: string, keyId: string): Promise<DeviceIdentity | null> {
      const found = await withStore<DeviceIdentity | undefined>(
        "identities",
        "readonly",
        (store) => store.get(keyId),
        database,
      );
      return found?.userId === userId ? found : null;
    },

    /** Toutes les clés de cette personne sur cet appareil. */
    async identitiesOf(userId: string): Promise<DeviceIdentity[]> {
      return (await identities()).filter((identity) => identity.userId === userId);
    },

    async save(identity: DeviceIdentity): Promise<void> {
      await withStore("identities", "readwrite", (store) => store.put(identity), database);
    },

    async forget(keyId: string): Promise<void> {
      await withStore("identities", "readwrite", (store) => store.delete(keyId), database);
    },

    /**
     * Retient la clé de la personne d'en face. Rend `true` quand elle a changé depuis la dernière
     * fois : on le dit, au cas où quelqu'un se serait glissé entre les deux.
     */
    async peerKeyChanged(userId: string, peerId: string, keyId: string): Promise<boolean> {
      const pair = `${userId}:${peerId}`;
      const known = await withStore<{ keyId: string } | undefined>(
        "peers",
        "readonly",
        (store) => store.get(pair),
        database,
      );
      if (known?.keyId === keyId) return false;
      await withStore("peers", "readwrite", (store) => store.put({ pair, keyId }), database);
      return known !== undefined;
    },
  };
}

export type KeyStore = ReturnType<typeof createKeyStore>;
