import { useEffect, useState } from "react";

import type { Opened, Sealable } from "@/lib/messaging/open";

/**
 * Les textes déchiffrés, par identifiant. Un message d'avant le chiffrement est lisible tout de
 * suite ; les autres apparaissent dès qu'ils sont ouverts. `version` change quand la clé de
 * l'appareil change : ce qui était illisible est alors réessayé.
 *
 * `messages` doit être mémorisé par l'appelant.
 */
export function useOpenedMessages(messages: readonly Sealable[], version: string): ReadonlyMap<string, Opened> {
  const [opened, setOpened] = useState<ReadonlyMap<string, Opened>>(new Map());

  useEffect(() => {
    if (!messages.some((message) => message.sealed)) return;
    let current = true;
    // Le chiffrement n'est téléchargé que s'il y a quelque chose à ouvrir.
    void import("@/lib/messaging/open")
      .then(({ openForViewer }) =>
        Promise.all(messages.map(async (message) => [message.id, await openForViewer(message)] as const)),
      )
      .then((entries) => {
        if (current) setOpened(new Map(entries));
      });
    return () => {
      current = false;
    };
  }, [messages, version]);

  return opened;
}
