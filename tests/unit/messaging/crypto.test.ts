// @vitest-environment node
// Le chiffrement de bout en bout : les deux personnes lisent, personne d'autre ; une clé révélée
// n'ouvre qu'un message ; le code de secours rend la clé privée, et lui seul.
import { beforeAll, describe, expect, it } from "vitest";

import {
  createKeyPair,
  deriveMessageKey,
  fromBase64,
  importPrivateKey,
  importPublicKey,
  openWithMessageKey,
  sealMessage,
  toBase64,
  type MessageContext,
  type Sealed,
} from "@/lib/messaging/crypto";
import {
  createRecoveryCode,
  formatRecoveryCode,
  readRecoveryCode,
  RECOVERY_CODE_DIGITS,
  unwrapPrivateKey,
  VAULT_ITERATIONS,
  wrapPrivateKey,
} from "@/lib/messaging/recovery";

type Person = { publicKey: string; privateKey: CryptoKey; pkcs8: Uint8Array<ArrayBuffer> };

async function person(): Promise<Person> {
  const pair = await createKeyPair();
  return { publicKey: pair.publicKey, privateKey: await importPrivateKey(pair.privateKey), pkcs8: pair.privateKey };
}

let awa: Person;
let ousmane: Person;
let binta: Person;

beforeAll(async () => {
  [awa, ousmane, binta] = await Promise.all([person(), person(), person()]);
});

const context: MessageContext = { conversationId: "c1", authorId: "awa", clientId: "m1" };

const fromAwa = (text: string, where: MessageContext = context) =>
  sealMessage({
    text,
    context: where,
    privateKey: awa.privateKey,
    peerPublicKey: ousmane.publicKey,
    senderKey: "cle-awa",
    recipientKey: "cle-ousmane",
  });

/** Ce que lit une personne : sa clé privée et la clé publique de l'autre. */
async function read(
  by: Person,
  peer: Person,
  { content, sealed }: { content: string; sealed: Sealed },
  where: MessageContext = context,
) {
  const key = await deriveMessageKey(by.privateKey, peer.publicKey, sealed.salt, where);
  return openWithMessageKey(content, sealed, where, key);
}

describe("un message", () => {
  const text = "Rendez-vous mardi à la pépinière 🌱\nJ'apporte les plants.";

  it("est lu par les deux personnes, et ne contient rien du texte", async () => {
    const sent = await fromAwa(text);
    expect(sent.content).not.toContain("pépinière");
    expect(new TextDecoder().decode(fromBase64(sent.content))).not.toContain("mardi");
    expect(await read(ousmane, awa, sent)).toBe(text);
    // L'autrice le relit avec sa propre clé privée.
    expect(await read(awa, ousmane, sent)).toBe(text);
  });

  it("n'est lu par personne d'autre", async () => {
    const sent = await fromAwa(text);
    expect(await read(binta, awa, sent)).toBeNull();
    expect(await read(binta, ousmane, sent)).toBeNull();
  });

  it("ne s'ouvre plus si on le modifie, ou si on le déplace", async () => {
    const sent = await fromAwa(text);
    const bytes = fromBase64(sent.content);
    bytes[0] = bytes[0]! ^ 1;
    expect(await read(ousmane, awa, { ...sent, content: toBase64(bytes) })).toBeNull();

    // Même clé, contexte différent : autre conversation, autre auteur, autre envoi.
    const key = await deriveMessageKey(ousmane.privateKey, awa.publicKey, sent.sealed.salt, context);
    for (const moved of [{ conversationId: "c2" }, { authorId: "ousmane" }, { clientId: "m2" }]) {
      expect(await openWithMessageKey(sent.content, sent.sealed, { ...context, ...moved }, key)).toBeNull();
    }
    expect(await openWithMessageKey(sent.content, { ...sent.sealed, senderKey: "autre" }, context, key)).toBeNull();
    expect(await openWithMessageKey(sent.content, { ...sent.sealed, version: 2 }, context, key)).toBeNull();
  });

  it("a sa propre clé : en révéler une n'ouvre aucun autre message", async () => {
    const first = await fromAwa("le premier", { ...context, clientId: "m1" });
    const second = await fromAwa("le second", { ...context, clientId: "m2" });
    const where = { ...context, clientId: "m1" };
    const revealed = await deriveMessageKey(ousmane.privateKey, awa.publicKey, first.sealed.salt, where);

    expect(await openWithMessageKey(first.content, first.sealed, where, revealed)).toBe("le premier");
    expect(await openWithMessageKey(second.content, second.sealed, { ...context, clientId: "m2" }, revealed)).toBeNull();
    expect(await openWithMessageKey(first.content, first.sealed, where, "pas-une-clé")).toBeNull();
  });

  it("est nettoyé à la lecture : le serveur n'a pas pu le faire", async () => {
    const trap = await fromAwa("fichier‮gpj.exe\u0007 ​fin");
    expect(await read(ousmane, awa, trap)).toBe("fichiergpj.exe fin");
  });

  it("tient dans la taille que le serveur accepte, même au plus long", async () => {
    const sent = await fromAwa("🌍".repeat(1000));
    expect(sent.content.length).toBeLessThanOrEqual(5400);
  });
});

it("refuse une clé publique qui n'est pas un point de la courbe", async () => {
  await expect(importPublicKey(toBase64(new Uint8Array(65)))).rejects.toThrow();
  await expect(importPublicKey(awa.publicKey)).resolves.toBeDefined();
});

describe("code de secours", () => {
  it("est fait de 24 chiffres tirés au hasard, à recopier par groupes de quatre", () => {
    const codes = Array.from({ length: 20 }, createRecoveryCode);
    for (const code of codes) expect(code).toMatch(new RegExp(`^\\d{${RECOVERY_CODE_DIGITS}}$`));
    expect(new Set(codes).size).toBe(20);
    expect(formatRecoveryCode("123456789012")).toBe("1234 5678 9012");
    expect(formatRecoveryCode("")).toBe("");
  });

  it("se lit avec des espaces, des tirets ou des chiffres arabes", () => {
    expect(readRecoveryCode(" 1234-5678 9012 ")).toBe("123456789012");
    expect(readRecoveryCode("١٢٣٤ ۵۶۷۸")).toBe("12345678");
  });

  it("rend la clé privée, et lui seul, à la bonne personne", async () => {
    const owner = { userId: "awa", publicKey: awa.publicKey };
    const code = createRecoveryCode();
    const vault = await wrapPrivateKey(awa.pkcs8, code, owner, 1000);

    expect(await unwrapPrivateKey(vault, code, owner)).toEqual(awa.pkcs8);
    expect(await unwrapPrivateKey(vault, createRecoveryCode(), owner)).toBeNull();
    expect(await unwrapPrivateKey(vault, code, { ...owner, userId: "binta" })).toBeNull();
    expect(await unwrapPrivateKey(vault, code, { ...owner, publicKey: binta.publicKey })).toBeNull();
  });

  it("coûte assez cher à essayer", async () => {
    const vault = await wrapPrivateKey(awa.pkcs8, createRecoveryCode(), { userId: "awa", publicKey: awa.publicKey });
    expect(vault.iterations).toBe(VAULT_ITERATIONS);
    expect(VAULT_ITERATIONS).toBeGreaterThanOrEqual(600_000);
  });
});
