// La place du téléphone : on demande au navigateur de ne pas effacer la file, et on prévient avant
// qu'il n'en reste plus.

import { LOW_STORAGE_BYTES } from "@/constants/offline";

export function isStorageLow({ quota, usage }: StorageEstimate): boolean {
  if (quota === undefined || usage === undefined || quota <= 0) return false;
  return quota - usage < LOW_STORAGE_BYTES || usage / quota > 0.9;
}

/** Faux quand le navigateur ne sait pas le dire. */
export async function readStorageLow(storage: StorageManager | undefined = navigator.storage): Promise<boolean> {
  try {
    return storage?.estimate ? isStorageLow(await storage.estimate()) : false;
  } catch {
    return false;
  }
}

/** Sans cela, un téléphone plein peut effacer les arbres pas encore envoyés. */
export async function requestPersistence(storage: StorageManager | undefined = navigator.storage): Promise<boolean> {
  try {
    if (!storage?.persist) return false;
    return (await storage.persisted?.()) === true || (await storage.persist());
  } catch {
    return false;
  }
}
