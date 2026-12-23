// Chiffrer puis envoyer : le même chemin pour l'écran d'une conversation, la première prise de
// contact et la file hors ligne. Le texte ne quitte jamais l'appareil en clair.

import { sanitizeText } from "@/lib/security/sanitize";
import { socialRequest } from "@/lib/social/client";

import { sealMessage } from "./crypto";
import { createKeyStore, type DeviceIdentity, type KeyStore } from "./key-store";
import { failureOutcome, postMessage, type SendOutcome } from "./send";
import type { ConversationKeys } from "./types";

export type SealedSendInput = {
  userId: string;
  conversationId: string;
  clientId: string;
  content: string;
  /** Les clés que l'écran connaît déjà ; sinon elles sont lues. */
  keys?: ConversationKeys;
  fetcher?: typeof fetch;
  store?: KeyStore;
};

async function sealAndPost(
  { userId, conversationId, clientId, content, fetcher, store = createKeyStore() }: SealedSendInput,
  keys: ConversationKeys,
): Promise<SendOutcome> {
  let identity: DeviceIdentity | null = null;
  try {
    identity = keys.mine ? await store.identity(userId, keys.mine) : null;
  } catch {
    // Base locale illisible : comme un appareil sans clé.
  }
  if (!identity) return { status: "locked" };
  if (!keys.other) return { status: "refused", reason: "noKey" };
  // Le serveur ne voit pas le texte : c'est ici qu'il est débarrassé de ce qui trompe.
  const text = sanitizeText(content, { multiline: true });
  if (!text) return { status: "refused", reason: "other" };

  const { content: ciphertext, sealed } = await sealMessage({
    text,
    context: { conversationId, authorId: userId, clientId },
    privateKey: identity.privateKey,
    peerPublicKey: keys.other.publicKey,
    senderKey: identity.keyId,
    recipientKey: keys.other.id,
  });
  return postMessage(
    conversationId,
    {
      client_id: clientId,
      content: ciphertext,
      salt: sealed.salt,
      iv: sealed.iv,
      sender_key: sealed.senderKey,
      recipient_key: sealed.recipientKey,
    },
    fetcher,
  );
}

export async function sendSealed(input: SealedSendInput): Promise<SendOutcome> {
  let known = input.keys;
  // Une clé a pu changer entre la lecture et l'envoi : on relit une fois.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (!known) {
      const read = await socialRequest<ConversationKeys>(`/api/conversations/${input.conversationId}/keys`, {
        ...(input.fetcher ? { fetcher: input.fetcher } : {}),
      });
      if (!read.ok) return failureOutcome(read);
      known = read.data;
    }
    const outcome = await sealAndPost(input, known);
    if (outcome.status !== "stale") return outcome;
    known = undefined;
  }
  return { status: "offline" };
}
