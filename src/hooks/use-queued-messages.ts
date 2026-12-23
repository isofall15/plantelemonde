import { useEffect, useRef, useState } from "react";

import { subscribeOutbox } from "@/lib/offline/events";
import { createMessageQueue, type QueuedMessage } from "@/lib/offline/message-queue";

type QueuedMessagesOptions = {
  userId: string;
  conversationId: string;
  /** Un message a quitté la file : il est parti, ou la personne l'a retiré. */
  onLeft: () => void;
  /** Plus rien n'attend d'être envoyé. */
  onIdle: () => void;
};

/** Les messages de cette conversation gardés sur l'appareil : ceux qui attendent et les refusés. */
export function useQueuedMessages({ userId, conversationId, onLeft, onIdle }: QueuedMessagesOptions): QueuedMessage[] {
  const [queued, setQueued] = useState<QueuedMessage[]>([]);
  const waiting = useRef<string[]>([]);

  useEffect(() => {
    let current = true;
    const load = async () => {
      const items = await createMessageQueue()
        .list(userId, conversationId)
        .catch(() => []);
      if (!current) return;
      const still = new Set(items.map((item) => item.clientId));
      const left = waiting.current.some((clientId) => !still.has(clientId));
      waiting.current = [...still];
      setQueued(items);
      if (items.every((item) => item.refused)) onIdle();
      if (left) onLeft();
    };
    const unsubscribe = subscribeOutbox(() => void load());
    void load();
    return () => {
      current = false;
      unsubscribe();
    };
  }, [userId, conversationId, onLeft, onIdle]);

  return queued;
}
