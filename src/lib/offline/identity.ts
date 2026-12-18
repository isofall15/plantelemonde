// La personne connue de l'appareil, pour remplir le formulaire sans réseau : son identifiant, son
// nom et son pays. Ni adresse e-mail ni jeton. Effacée à la déconnexion.

import type { Planter } from "@/services/plantations/planter";

import { withStore, type DatabaseOptions } from "./db";

export type Identity = { userId: string; planter: Planter; savedAt: number };

const KEY = "current";

export async function rememberIdentity(
  userId: string,
  planter: Planter,
  options: DatabaseOptions = {},
  now = Date.now(),
): Promise<void> {
  const identity: Identity = { userId, planter, savedAt: now };
  await withStore("identity", "readwrite", (store) => store.put(identity, KEY), options);
}

export async function readIdentity(options: DatabaseOptions = {}): Promise<Identity | null> {
  return (await withStore<Identity | undefined>("identity", "readonly", (store) => store.get(KEY), options)) ?? null;
}
