// Les clés de messagerie des comptes de test : créées comme le fait un téléphone, avec un code de
// secours connu du test, puis posées dans le navigateur qui doit les avoir.
import { randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";

import { createKeyPair, importPrivateKey, sealMessage, toBase64 } from "../../../src/lib/messaging/crypto";
import { createRecoveryCode, wrapPrivateKey } from "../../../src/lib/messaging/recovery";
import { trustedClient } from "./session";

export type TestKey = {
  userId: string;
  keyId: string;
  publicKey: string;
  pkcs8: Uint8Array<ArrayBuffer>;
  /** Le code de secours, que la personne dit avoir gardé. */
  code: string;
};

export async function giveKey(userId: string): Promise<TestKey> {
  const { publicKey, privateKey } = await createKeyPair();
  const keyId = randomUUID();
  const code = createRecoveryCode();
  const vault = await wrapPrivateKey(privateKey, code, { userId, publicKey });
  const db = trustedClient();
  const saved = await db.rpc("set_messaging_key", {
    p_actor_id: userId,
    p_key_id: keyId,
    p_public_key: publicKey,
    p_wrapped_key: vault.wrappedKey,
    p_salt: vault.salt,
    p_iv: vault.iv,
    p_iterations: vault.iterations,
  });
  if (saved.error) throw new Error(`Clé de test impossible : ${saved.error.message}`);
  const confirmed = await db.rpc("confirm_messaging_key", { p_actor_id: userId, p_key_id: keyId });
  if (confirmed.error) throw new Error(`Confirmation de la clé impossible : ${confirmed.error.message}`);
  return { userId, keyId, publicKey, pkcs8: privateKey, code };
}

/** Range la clé sur l'appareil, comme après la première visite. La page quitte ce qu'elle affichait. */
export async function installKey(page: Page, { userId, keyId, publicKey, pkcs8 }: TestKey): Promise<void> {
  // Une page du même site sans le code de l'application : rien n'y lit la base pendant l'écriture.
  await page.goto("/robots.txt");
  await page.evaluate(
    async (identity) => {
      const bytes = Uint8Array.from(atob(identity.pkcs8), (character) => character.charCodeAt(0));
      const privateKey = await crypto.subtle.importKey("pkcs8", bytes, { name: "ECDH", namedCurve: "P-256" }, false, [
        "deriveBits",
      ]);
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("ptm-keys", 1);
        request.onupgradeneeded = () => {
          request.result.createObjectStore("identities", { keyPath: "keyId" });
          request.result.createObjectStore("peers", { keyPath: "pair" });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction("identities", "readwrite");
        const { keyId: id, userId: owner, publicKey: shared } = identity;
        transaction.objectStore("identities").put({ keyId: id, userId: owner, publicKey: shared, privateKey, pendingCode: null });
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
      });
      database.close();
    },
    { userId, keyId, publicKey, pkcs8: toBase64(pkcs8) },
  );
}

/** Ce que l'appareil de l'auteur enverrait pour ce texte. */
export async function sealFor(author: TestKey, recipient: TestKey, conversationId: string, text: string) {
  const clientId = randomUUID();
  const { content, sealed } = await sealMessage({
    text,
    context: { conversationId, authorId: author.userId, clientId },
    privateKey: await importPrivateKey(author.pkcs8),
    peerPublicKey: recipient.publicKey,
    senderKey: author.keyId,
    recipientKey: recipient.keyId,
  });
  return { clientId, content, sealed };
}
