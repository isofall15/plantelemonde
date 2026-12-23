// Ouvrir un message pour la personne qui le regarde, avec la clé gardée sur son appareil.

import { deriveMessageKey, openWithMessageKey, type Sealed } from "./crypto";
import { createKeyStore, type KeyStore } from "./key-store";

export type Sealable = {
  /** Unique pour ce texte : sert à ranger le résultat. */
  id: string;
  content: string;
  sealed: Sealed | null;
  mine: boolean;
  clientId: string;
  conversationId: string;
  userId: string;
  otherId: string;
  /** La clé publique de l'autre pour ce message. */
  peerKey: string | null | undefined;
};

/** `text` à `null` : illisible ici. `key` : la clé de ce seul message, à remettre pour le signaler. */
export type Opened = { text: string | null; key: string | null };

const closed: Opened = { text: null, key: null };

export async function openForViewer(message: Sealable, store: KeyStore = createKeyStore()): Promise<Opened> {
  const { content, sealed, mine, clientId, conversationId, userId, otherId, peerKey } = message;
  if (!sealed) return { text: content, key: null };
  try {
    const identity = await store.identity(userId, mine ? sealed.senderKey : sealed.recipientKey);
    if (!identity || !peerKey) return closed;
    const context = { conversationId, authorId: mine ? userId : otherId, clientId };
    const key = await deriveMessageKey(identity.privateKey, peerKey, sealed.salt, context);
    const text = await openWithMessageKey(content, sealed, context, key);
    return text === null ? closed : { text, key };
  } catch {
    return closed;
  }
}
