// Les messages écrits sans réseau : gardés sur l'appareil jusqu'à ce que le serveur les ait reçus.
// Chacun appartient à un compte et n'est montré et envoyé que pour lui.

import { messagingLimits } from "@/constants/messaging";
import type { MessagingRefusal } from "@/lib/messaging/types";

import { withStore, type DatabaseOptions } from "./db";
import { announceMessageQueue } from "./events";

export type QueuedMessage = {
  /** L'identifiant d'envoi : le serveur n'enregistre qu'un message pour lui. */
  clientId: string;
  userId: string;
  conversationId: string;
  content: string;
  createdAt: number;
  attempts: number;
  nextAttemptAt: number;
  /** Refusé par le serveur : il reste affiché jusqu'à ce que la personne l'efface. */
  refused: MessagingRefusal | null;
};

export function createMessageQueue(options: DatabaseOptions = {}) {
  const all = async (): Promise<QueuedMessage[]> => {
    const items = await withStore<QueuedMessage[]>("messages", "readonly", (store) => store.getAll(), options);
    // Dans l'ordre où ils ont été écrits : c'est celui de l'envoi.
    return items.sort((first, second) => first.createdAt - second.createdAt);
  };

  // Un message refusé n'attend plus rien : il ne compte pas parmi les envois en attente.
  const announce = async () => announceMessageQueue((await all()).filter((item) => !item.refused).length);

  const put = async (item: QueuedMessage): Promise<void> => {
    await withStore("messages", "readwrite", (store) => store.put(item), options);
    await announce();
  };

  return {
    all,
    put,
    announce,

    async list(userId: string, conversationId: string): Promise<QueuedMessage[]> {
      return (await all()).filter((item) => item.userId === userId && item.conversationId === conversationId);
    },

    /** `full` : la limite est atteinte, le message n'est pas gardé. */
    async add(
      message: Pick<QueuedMessage, "clientId" | "userId" | "conversationId" | "content">,
      now = Date.now(),
    ): Promise<"added" | "full"> {
      if ((await all()).length >= messagingLimits.maxQueued) return "full";
      await put({ ...message, createdAt: now, attempts: 0, nextAttemptAt: now, refused: null });
      return "added";
    },

    async remove(clientId: string): Promise<void> {
      await withStore("messages", "readwrite", (store) => store.delete(clientId), options);
      await announce();
    },
  };
}

export type MessageQueue = ReturnType<typeof createMessageQueue>;
