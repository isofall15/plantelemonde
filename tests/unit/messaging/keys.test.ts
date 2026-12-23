// @vitest-environment node
// La clé de chacun sur ses appareils : créée à la première visite, retrouvée avec le code de secours,
// remplacée quand il est perdu. Un faux serveur tient le rôle de l'API.
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";

import { createKeyStore, type KeyStore } from "@/lib/messaging/key-store";
import { confirmRecoveryCode, createKey, ensureKey, unlockKey } from "@/lib/messaging/key-session";
import { openForViewer } from "@/lib/messaging/open";
import { sendSealed } from "@/lib/messaging/sealed-send";
import type { SealedBody } from "@/lib/messaging/send";
import type { ConversationKeys, OwnKey } from "@/lib/messaging/types";

type Account = { key: (OwnKey & { publicKey: string }) | null };

/** Le serveur vu d'une personne : sa clé, et la conversation `c1` avec `other`. */
function server(me: Account, other: Account, options: { fail?: () => boolean; lose?: boolean } = {}) {
  const posted: SealedBody[] = [];
  let keysRead = 0;
  const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status });
  const currentKeys = (): ConversationKeys => ({
    mine: me.key?.keyId ?? null,
    other: other.key ? { id: other.key.keyId, publicKey: other.key.publicKey } : null,
  });

  const fetcher: typeof fetch = async (input, init) => {
    const path = String(input);
    const body = init?.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : null;
    if (options.fail?.()) throw new TypeError("coupure");

    if (path === "/api/messaging/key" && !body) return reply(200, { data: me.key });
    if (path === "/api/messaging/key") {
      if (me.key && !body!.replace) return reply(409, { error: { code: "CONFLICT" } });
      me.key = {
        keyId: body!.key_id as string,
        publicKey: body!.public_key as string,
        vault: {
          wrappedKey: body!.wrapped_key as string,
          salt: body!.salt as string,
          iv: body!.iv as string,
          iterations: body!.iterations as number,
        },
        confirmed: false,
      };
      // La clé est enregistrée, mais la réponse se perd en route.
      if (options.lose) throw new TypeError("réponse perdue");
      return reply(201, { data: null });
    }
    if (path === "/api/messaging/key/confirm") {
      if (!me.key || me.key.keyId !== body!.key_id) return reply(404, { error: { code: "NOT_FOUND" } });
      me.key.confirmed = true;
      return reply(200, { data: null });
    }
    if (path === "/api/conversations/c1/keys") {
      keysRead += 1;
      return reply(200, { data: currentKeys() });
    }
    const sent = body as unknown as SealedBody;
    if (sent.recipient_key !== other.key?.keyId || sent.sender_key !== me.key?.keyId) {
      return reply(409, { error: { code: "CONFLICT", fields: ["messaging.keys"] } });
    }
    posted.push(sent);
    return reply(201, { data: { id: "m1" } });
  };

  return { fetcher, posted, currentKeys, keysRead: () => keysRead };
}

/** Un appareil : sa propre base de clés. */
const device = () => createKeyStore({ factory: new IDBFactory() });
// Peu de tours : la force du code est vérifiée dans crypto.test.ts.
const fast = (store: KeyStore, fetcher: typeof fetch) => ({ store, fetcher, iterations: 600_000 });

let awa: Account;
let ousmane: Account;

beforeEach(() => {
  awa = { key: null };
  ousmane = { key: null };
});

async function ready(store: KeyStore, fetcher: typeof fetch, userId = "awa") {
  const state = await ensureKey(userId, fast(store, fetcher));
  if (state.status !== "ready") throw new Error(`clé non créée : ${state.status}`);
  return state;
}

describe("première visite", () => {
  it("crée la clé sans rien demander, et garde le code jusqu'à ce qu'il soit recopié", async () => {
    const api = server(awa, ousmane);
    const store = device();
    const state = await ready(store, api.fetcher);

    expect(state.pendingCode).toMatch(/^\d{24}$/);
    expect(awa.key!.keyId).toBe(state.keyId);
    // Le serveur n'a ni le code ni la clé privée en clair.
    expect(JSON.stringify(awa.key)).not.toContain(state.pendingCode!);
    // La clé privée ne se relit pas sur l'appareil.
    const identity = await store.identity("awa", state.keyId);
    expect(identity!.privateKey.extractable).toBe(false);

    expect(await ready(store, api.fetcher)).toEqual(state);
    expect(await confirmRecoveryCode("awa", state.keyId, fast(store, api.fetcher))).toBe(true);
    expect(awa.key!.confirmed).toBe(true);
    expect((await ready(store, api.fetcher)).pendingCode).toBeNull();
    expect((await store.identity("awa", state.keyId))!.pendingCode).toBeNull();
  });

  it("ne crée qu'une clé quand deux écrans la demandent en même temps", async () => {
    const api = server(awa, ousmane);
    const store = device();
    const [first, second] = await Promise.all([ready(store, api.fetcher), ready(store, api.fetcher)]);
    expect(first).toBe(second);
    expect(await store.identitiesOf("awa")).toHaveLength(1);
  });

  it("garde la clé quand la réponse se perd : la visite suivante la retrouve", async () => {
    const store = device();
    const lost = server(awa, ousmane, { lose: true });
    expect(await ensureKey("awa", fast(store, lost.fetcher))).toEqual({ status: "unavailable" });
    const state = await ready(store, server(awa, ousmane).fetcher);
    expect(state.keyId).toBe(awa.key!.keyId);
    expect(state.pendingCode).toMatch(/^\d{24}$/);
  });

  it("ne demande rien sans réseau", async () => {
    const api = server(awa, ousmane, { fail: () => true });
    expect(await ensureKey("awa", fast(device(), api.fetcher))).toEqual({ status: "unavailable" });
  });

  it("reprend la clé créée au même instant par un autre onglet", async () => {
    const api = server(awa, ousmane);
    const store = device();
    const first = await ready(store, api.fetcher);
    // Cet appel n'avait pas vu la clé : le serveur la refuse, et l'appareil la retrouve.
    const again = await createKey("awa", { replace: false }, fast(store, api.fetcher));
    expect(again).toEqual(first);
    expect(await store.identitiesOf("awa")).toHaveLength(1);
  });
});

describe("autre appareil", () => {
  it("demande le code de secours, refuse un mauvais, puis rouvre avec le bon", async () => {
    const api = server(awa, ousmane);
    const first = await ready(device(), api.fetcher);
    const phone = device();

    expect(await ensureKey("awa", fast(phone, api.fetcher))).toEqual({ status: "locked" });
    expect(await unlockKey("awa", "0000 0000 0000 0000 0000 0000", fast(phone, api.fetcher))).toBe("wrong");
    expect(await unlockKey("awa", first.pendingCode!, fast(phone, api.fetcher))).toBe("unlocked");
    expect(await ready(phone, api.fetcher)).toEqual({ status: "ready", keyId: first.keyId, pendingCode: null });
    expect(awa.key!.confirmed).toBe(true);
  });

  it("repart d'un code neuf quand l'ancien est perdu", async () => {
    const api = server(awa, ousmane);
    const first = await ready(device(), api.fetcher);
    const phone = device();
    const next = await createKey("awa", { replace: true }, fast(phone, api.fetcher));

    expect(next).toMatchObject({ status: "ready" });
    expect(awa.key!.keyId).not.toBe(first.keyId);
    expect(await unlockKey("awa", first.pendingCode!, fast(device(), api.fetcher))).toBe("wrong");
  });

  it("ne sait pas rouvrir sans réseau", async () => {
    const api = server(awa, ousmane, { fail: () => true });
    expect(await unlockKey("awa", "1234", fast(device(), api.fetcher))).toBe("unavailable");
  });
});

describe("envoyer puis lire", () => {
  const send = (store: KeyStore, fetcher: typeof fetch, keys?: ConversationKeys) =>
    sendSealed({
      userId: "awa",
      conversationId: "c1",
      clientId: "m1",
      content: "À mardi",
      store,
      fetcher,
      ...(keys ? { keys } : {}),
    });

  it("chiffre pour l'autre, qui lit ; un tiers ne lit pas", async () => {
    const awaDevice = device();
    const ousmaneDevice = device();
    const mine = await ready(awaDevice, server(awa, ousmane).fetcher);
    await ready(ousmaneDevice, server(ousmane, awa).fetcher, "ousmane");

    const api = server(awa, ousmane);
    expect(await send(awaDevice, api.fetcher)).toMatchObject({ status: "sent" });
    const [body] = api.posted;
    expect(JSON.stringify(body)).not.toContain("À mardi");

    const message = {
      id: "m",
      content: body!.content,
      sealed: {
        version: 1,
        salt: body!.salt,
        iv: body!.iv,
        senderKey: body!.sender_key,
        recipientKey: body!.recipient_key,
      },
      clientId: "m1",
      conversationId: "c1",
    };
    const received = { ...message, mine: false, userId: "ousmane", otherId: "awa", peerKey: awa.key!.publicKey };
    expect(await openForViewer(received, ousmaneDevice)).toMatchObject({ text: "À mardi" });
    const sentBack = { ...message, mine: true, userId: "awa", otherId: "ousmane", peerKey: ousmane.key!.publicKey };
    expect(await openForViewer(sentBack, awaDevice)).toMatchObject({ text: "À mardi" });
    // Un autre appareil, sans la clé ; ou la clé de l'autre inconnue.
    expect(await openForViewer(received, device())).toEqual({ text: null, key: null });
    expect(await openForViewer({ ...received, peerKey: null }, ousmaneDevice)).toEqual({ text: null, key: null });
    expect(await openForViewer({ ...received, peerKey: "abîmée" }, ousmaneDevice)).toEqual({ text: null, key: null });
    expect(mine.keyId).toBe(body!.sender_key);
  });

  it("rend tel quel un message d'avant le chiffrement", async () => {
    const legacy = {
      id: "m",
      content: "Ancien message",
      sealed: null,
      mine: true,
      clientId: "c",
      conversationId: "c1",
      userId: "awa",
      otherId: "ousmane",
      peerKey: undefined,
    };
    expect(await openForViewer(legacy, device())).toEqual({ text: "Ancien message", key: null });
  });

  it("relit les clés une fois quand celle de l'autre vient de changer", async () => {
    const store = device();
    await ready(store, server(awa, ousmane).fetcher);
    await ready(device(), server(ousmane, awa).fetcher, "ousmane");
    const api = server(awa, ousmane);
    const stale = api.currentKeys();
    await createKey("ousmane", { replace: true }, fast(device(), server(ousmane, awa).fetcher));

    expect(await send(store, api.fetcher, stale)).toMatchObject({ status: "sent" });
    expect(api.keysRead()).toBe(1);
    expect(api.posted[0]!.recipient_key).toBe(ousmane.key!.keyId);
  });

  it("attend le code sur un appareil sans clé, et refuse d'écrire à qui n'en a pas", async () => {
    const api = server(awa, ousmane);
    const store = device();
    expect(await send(store, api.fetcher)).toEqual({ status: "locked" });
    await ready(store, api.fetcher);
    expect(await send(store, api.fetcher)).toEqual({ status: "refused", reason: "noKey" });
    expect(await send(device(), api.fetcher)).toEqual({ status: "locked" });
    expect(api.posted).toEqual([]);
  });

  it("nettoie le texte avant de le chiffrer, et n'envoie rien s'il n'en reste rien", async () => {
    const store = device();
    await ready(store, server(awa, ousmane).fetcher);
    const theirDevice = device();
    await ready(theirDevice, server(ousmane, awa).fetcher, "ousmane");
    const api = server(awa, ousmane);
    const post = (content: string) =>
      sendSealed({ userId: "awa", conversationId: "c1", clientId: "m1", content, store, fetcher: api.fetcher });

    expect(await post(" \u200B\u0007 ")).toEqual({ status: "refused", reason: "other" });
    expect(api.posted).toEqual([]);
    await post("  Bonjour   à toi  ");
    const [body] = api.posted;
    const sealed = { version: 1, salt: body!.salt, iv: body!.iv, senderKey: body!.sender_key, recipientKey: body!.recipient_key };
    expect(
      await openForViewer(
        {
          id: "m",
          content: body!.content,
          sealed,
          mine: false,
          clientId: "m1",
          conversationId: "c1",
          userId: "ousmane",
          otherId: "awa",
          peerKey: awa.key!.publicKey,
        },
        theirDevice,
      ),
    ).toMatchObject({ text: "Bonjour à toi" });
  });

  it("garde pour plus tard quand le réseau est coupé", async () => {
    expect(await send(device(), server(awa, ousmane, { fail: () => true }).fetcher)).toEqual({ status: "offline" });
  });
});

it("signale un changement de la clé d'en face, pas la première rencontre", async () => {
  const store = device();
  expect(await store.peerKeyChanged("awa", "ousmane", "k1")).toBe(false);
  expect(await store.peerKeyChanged("awa", "ousmane", "k1")).toBe(false);
  expect(await store.peerKeyChanged("awa", "ousmane", "k2")).toBe(true);
  expect(await store.peerKeyChanged("awa", "ousmane", "k2")).toBe(false);
  expect(await store.peerKeyChanged("binta", "ousmane", "k3")).toBe(false);
});
