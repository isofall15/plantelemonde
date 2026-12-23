// Chiffrement de bout en bout des messages (D-105) : Web Crypto seul, sans bibliothèque.
//
// Chaque personne a une paire de clés ECDH P-256. La clé privée reste sur ses appareils. Chaque
// message a sa propre clé AES-256, dérivée du secret des deux personnes et d'un sel tiré pour lui :
// révéler la clé d'un message (pour le signaler) n'ouvre aucun autre message.
//
// Le même code sert dans le navigateur, dans le Service Worker et sur le serveur, qui ne s'en sert
// que pour lire un message signalé.

import { sanitizeText } from "@/lib/security/sanitize";

export const CIPHER_VERSION = 1;

/** Ce qui accompagne un texte chiffré. Rien n'y est secret. */
export type Sealed = {
  version: number;
  salt: string;
  iv: string;
  /** Identifiants des clés publiques de l'auteur et du destinataire, au moment de l'envoi. */
  senderKey: string;
  recipientKey: string;
};

/** Le message auquel un texte chiffré appartient : déplacé ailleurs, il ne s'ouvre plus. */
export type MessageContext = { conversationId: string; authorId: string; clientId: string };

type Bytes = Uint8Array<ArrayBuffer>;

const ECDH = { name: "ECDH", namedCurve: "P-256" } as const;
const LABEL = "plantelemonde-message-v1";
const encoder = new TextEncoder();

export function toBase64(value: ArrayBuffer | Uint8Array): string {
  const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function fromBase64(value: string): Bytes {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export const randomBytes = (length: number): Bytes => crypto.getRandomValues(new Uint8Array(length));

/** Une paire neuve. La clé privée n'est exportable que le temps de la mettre à l'abri. */
export async function createKeyPair(): Promise<{ publicKey: string; privateKey: Bytes }> {
  const pair = await crypto.subtle.generateKey(ECDH, true, ["deriveBits"]);
  return {
    publicKey: toBase64(await crypto.subtle.exportKey("raw", pair.publicKey)),
    privateKey: new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey)),
  };
}

/** La clé privée telle que l'appareil la garde : utilisable, jamais relisible. */
export const importPrivateKey = (pkcs8: Bytes): Promise<CryptoKey> =>
  crypto.subtle.importKey("pkcs8", pkcs8, ECDH, false, ["deriveBits"]);

/** Refuse tout ce qui n'est pas un point de la courbe. */
export const importPublicKey = (publicKey: string): Promise<CryptoKey> =>
  crypto.subtle.importKey("raw", fromBase64(publicKey), ECDH, false, []);

/** La clé d'un seul message. Les deux personnes trouvent la même, chacune avec sa clé privée. */
export async function deriveMessageKey(
  privateKey: CryptoKey,
  peerPublicKey: string,
  salt: string,
  { conversationId, authorId, clientId }: MessageContext,
): Promise<string> {
  const shared = await crypto.subtle.deriveBits(
    { name: "ECDH", public: await importPublicKey(peerPublicKey) },
    privateKey,
    256,
  );
  const base = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveBits"]);
  const info = encoder.encode(JSON.stringify([LABEL, conversationId, authorId, clientId]));
  return toBase64(
    await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: fromBase64(salt), info }, base, 256),
  );
}

// Tout ce qui entoure le texte est authentifié avec lui : un champ changé, et il ne s'ouvre plus.
const boundTo = (sealed: Sealed, { conversationId, authorId, clientId }: MessageContext): Bytes =>
  encoder.encode(
    JSON.stringify([
      LABEL,
      sealed.version,
      conversationId,
      authorId,
      clientId,
      sealed.senderKey,
      sealed.recipientKey,
    ]),
  );

const aesKey = (key: string, usage: "encrypt" | "decrypt") =>
  crypto.subtle.importKey("raw", fromBase64(key), "AES-GCM", false, [usage]);

export type SealInput = {
  text: string;
  context: MessageContext;
  privateKey: CryptoKey;
  peerPublicKey: string;
  senderKey: string;
  recipientKey: string;
};

export async function sealMessage({
  text,
  context,
  privateKey,
  peerPublicKey,
  senderKey,
  recipientKey,
}: SealInput): Promise<{ content: string; sealed: Sealed }> {
  const sealed: Sealed = {
    version: CIPHER_VERSION,
    salt: toBase64(randomBytes(16)),
    iv: toBase64(randomBytes(12)),
    senderKey,
    recipientKey,
  };
  const key = await deriveMessageKey(privateKey, peerPublicKey, sealed.salt, context);
  const content = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: fromBase64(sealed.iv), additionalData: boundTo(sealed, context) },
    await aesKey(key, "encrypt"),
    encoder.encode(text),
  );
  return { content: toBase64(content), sealed };
}

/**
 * Le texte d'un message avec sa clé, ou `null` s'il ne s'ouvre pas. L'auteur chiffre ce qu'il veut :
 * le texte est nettoyé ici, à la lecture, puisque le serveur n'a pas pu le faire.
 */
export async function openWithMessageKey(
  content: string,
  sealed: Sealed,
  context: MessageContext,
  key: string,
): Promise<string | null> {
  if (sealed.version !== CIPHER_VERSION) return null;
  try {
    const bytes = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(sealed.iv), additionalData: boundTo(sealed, context) },
      await aesKey(key, "decrypt"),
      fromBase64(content),
    );
    return sanitizeText(new TextDecoder().decode(bytes), { multiline: true });
  } catch {
    return null;
  }
}
