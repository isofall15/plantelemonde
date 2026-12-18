"use client";

import { useEffect, useState } from "react";

import { subscribeOutbox, unsentCount } from "@/lib/offline/events";
import type { OutboxItem } from "@/lib/offline/outbox";

const none: OutboxItem[] = [];

/** Les arbres pas encore envoyés de la personne connue de cet appareil, tenus à jour. */
export function useLocalTrees(): OutboxItem[] {
  const [trees, setTrees] = useState<OutboxItem[]>(none);

  useEffect(() => {
    let current = true;
    // La base locale n'est chargée que s'il y a quelque chose à montrer.
    const load = async () => {
      let found = none;
      if (unsentCount() > 0) {
        try {
          const [{ readIdentity }, { createOutbox }] = await Promise.all([
            import("@/lib/offline/identity"),
            import("@/lib/offline/outbox"),
          ]);
          const identity = await readIdentity();
          if (identity) found = await createOutbox().list(identity.userId);
        } catch {
          // Base locale refusée : il n'y a rien à montrer.
        }
      }
      if (current) setTrees(found);
    };
    const unsubscribe = subscribeOutbox(() => void load());
    void load();
    return () => {
      current = false;
      unsubscribe();
    };
  }, []);

  return trees;
}
