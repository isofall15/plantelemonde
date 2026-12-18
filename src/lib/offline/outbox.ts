// La file d'envoi : un arbre déclaré sans réseau y reste, avec sa photo, jusqu'à ce que le serveur
// l'ait reçu. Il appartient à un compte et n'est montré et envoyé que pour lui.

import { MAX_OFFLINE_DRAFTS } from "@/constants/offline";

import { withStore, type DatabaseOptions } from "./db";
import { announceOutbox } from "./events";
import type { PlantationSubmission, SubmitFailure } from "./submitter";

export type OutboxStatus =
  /** Attend le réseau, ou son tour. */
  | "pending"
  /** En cours d'envoi. */
  | "sending"
  /** La session est fermée : il faut se reconnecter. */
  | "needsLogin"
  /** Refusé par le serveur : à corriger ou à supprimer. */
  | "rejected"
  /** Trop d'échecs : repart sur « Réessayer ». */
  | "abandoned";

export type OutboxItem = {
  /** L'identifiant d'envoi : le serveur ne crée qu'un arbre pour lui, quel que soit le nombre d'essais. */
  clientId: string;
  userId: string;
  createdAt: number;
  updatedAt: number;
  data: PlantationSubmission["data"];
  // Des octets et non un Blob : de vieux navigateurs ne savent pas garder un Blob.
  photo: { bytes: ArrayBuffer; type: string };
  status: OutboxStatus;
  attempts: number;
  nextAttemptAt: number;
  reason: SubmitFailure["reason"] | null;
};

export function createOutbox(options: DatabaseOptions = {}) {
  const all = async (): Promise<OutboxItem[]> => {
    const items = await withStore<OutboxItem[]>("outbox", "readonly", (store) => store.getAll(), options);
    // Dans l'ordre où les arbres ont été déclarés : c'est celui de l'envoi.
    return items.sort((first, second) => first.createdAt - second.createdAt);
  };

  const get = (clientId: string) =>
    withStore<OutboxItem | undefined>("outbox", "readonly", (store) => store.get(clientId), options);

  const announce = async () => announceOutbox((await all()).length);

  const put = async (item: OutboxItem): Promise<void> => {
    await withStore("outbox", "readwrite", (store) => store.put(item), options);
    await announce();
  };

  return {
    all,
    get,
    put,

    async list(userId: string): Promise<OutboxItem[]> {
      return (await all()).filter((item) => item.userId === userId);
    },

    /** `full` : la limite est atteinte, l'arbre n'est pas gardé. */
    async add(userId: string, draft: PlantationSubmission, now = Date.now()): Promise<"added" | "full"> {
      const items = await all();
      const existing = items.find((item) => item.clientId === draft.clientId);
      if (!existing && items.length >= MAX_OFFLINE_DRAFTS) return "full";

      await put({
        clientId: draft.clientId,
        userId,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        data: draft.data,
        photo: { bytes: await draft.photo.arrayBuffer(), type: draft.photo.type },
        status: "pending",
        attempts: 0,
        nextAttemptAt: now,
        reason: null,
      });
      return "added";
    },

    async remove(clientId: string): Promise<void> {
      await withStore("outbox", "readwrite", (store) => store.delete(clientId), options);
      await announce();
    },

    /** « Réessayer » : l'envoi repart de zéro, tout de suite. */
    async retry(clientId: string, now = Date.now()): Promise<void> {
      const item = await get(clientId);
      if (item) await put({ ...item, status: "pending", attempts: 0, nextAttemptAt: now, updatedAt: now, reason: null });
    },
  };
}

export type Outbox = ReturnType<typeof createOutbox>;
