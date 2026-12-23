// @vitest-environment node
// Les messages écrits sans réseau : gardés, envoyés dans l'ordre au nom de la bonne personne, une
// seule fois, ou gardés avec la raison d'un refus.
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { messagingLimits } from "@/constants/messaging";
import { createKeyPair, importPrivateKey, deriveMessageKey, openWithMessageKey } from "@/lib/messaging/crypto";
import { createKeyStore } from "@/lib/messaging/key-store";
import { OWNER_HEADER } from "@/constants/offline";
import type { SendOutcome } from "@/lib/messaging/send";
import { openDatabase, migrations, withStore } from "@/lib/offline/db";
import { createMessageQueue, type QueuedMessage } from "@/lib/offline/message-queue";
import { runMessageSync } from "@/lib/offline/message-sync";

let factory: IDBFactory;

beforeEach(() => {
  factory = new IDBFactory();
});

const message = (clientId: string, userId = "awa", conversationId = "c1") => ({
  clientId,
  userId,
  conversationId,
  content: `texte ${clientId}`,
});

const queueWith = async (...ids: string[]) => {
  const queue = createMessageQueue({ factory });
  for (const [index, id] of ids.entries()) await queue.add(message(id), 1000 + index);
  return queue;
};

const sent: SendOutcome = {
  status: "sent",
  message: { id: "m", clientId: "c", mine: true, content: "x", createdAt: "2026-12-23T10:00:00Z", sealed: null },
};
const account = async () => ({ id: "awa" });
const now = () => 100_000;

describe("file des messages", () => {
  it("garde les messages d'une personne et d'une conversation, dans l'ordre d'écriture", async () => {
    const queue = createMessageQueue({ factory });
    await queue.add(message("b"), 2000);
    await queue.add(message("a"), 1000);
    await queue.add(message("autre", "binta"), 500);
    await queue.add(message("ailleurs", "awa", "c2"), 600);

    expect((await queue.list("awa", "c1")).map((item) => item.clientId)).toEqual(["a", "b"]);
    await queue.remove("a");
    expect((await queue.list("awa", "c1")).map((item) => item.clientId)).toEqual(["b"]);
  });

  it("refuse au-delà de sa limite", async () => {
    const queue = createMessageQueue({ factory });
    for (let i = 0; i < messagingLimits.maxQueued; i += 1) await queue.add(message(`m${i}`), i);
    expect(await queue.add(message("de-trop"))).toBe("full");
  });

  it("s'ajoute à une base de l'ancienne version sans perdre les arbres gardés", async () => {
    const before = migrations.slice(0, 1);
    await withStore("outbox", "readwrite", (store) => store.put({ clientId: "arbre" }), { factory, steps: before });

    const database = await openDatabase({ factory });
    expect([...database.objectStoreNames]).toContain("messages");
    database.close();
    expect(await withStore("outbox", "readonly", (store) => store.count(), { factory })).toBe(1);
  });
});

describe("envoi de la file", () => {
  it("envoie dans l'ordre et retire ce qui est parti", async () => {
    const queue = await queueWith("a", "b");
    const send = vi.fn<(item: QueuedMessage) => Promise<SendOutcome>>(async () => sent);
    expect(await runMessageSync({ queue, account, send, now })).toEqual({ sent: 2, retryAt: null });
    expect(send.mock.calls.map(([item]) => item.clientId)).toEqual(["a", "b"]);
    expect(await queue.all()).toEqual([]);
  });

  it("n'envoie que les messages de la personne connectée, et aucun sans session", async () => {
    const queue = await queueWith("a");
    await queue.add(message("b", "binta"), 2000);
    const send = vi.fn(async () => sent);

    expect(await runMessageSync({ queue, account: async () => null, send, now })).toEqual({ sent: 0, retryAt: null });
    expect(send).not.toHaveBeenCalled();
    await runMessageSync({ queue, account, send, now });
    expect((await queue.all()).map((item) => item.clientId)).toEqual(["b"]);
  });

  it("revient plus tard quand la session ne peut pas être lue", async () => {
    const queue = await queueWith("a");
    const report = await runMessageSync({
      queue,
      account: async () => Promise.reject(new Error("coupure")),
      send: vi.fn(),
      now,
      random: () => 0,
    });
    expect(report.retryAt).toBeGreaterThan(now());
  });

  it("garde avec sa raison un message refusé, et passe au suivant", async () => {
    const queue = await queueWith("a", "b");
    const send = vi.fn<(item: QueuedMessage) => Promise<SendOutcome>>(async (item) =>
      item.clientId === "a" ? { status: "refused", reason: "blocked" } : sent,
    );
    expect(await runMessageSync({ queue, account, send, now })).toEqual({ sent: 1, retryAt: null });
    expect(await queue.all()).toEqual([expect.objectContaining({ clientId: "a", refused: "blocked" })]);
    // Un refus ne repart jamais tout seul.
    await runMessageSync({ queue, account, send, now });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("attend le délai demandé sans doubler les messages suivants", async () => {
    const queue = await queueWith("a", "b");
    const send = vi.fn(async (): Promise<SendOutcome> => ({ status: "slow", retryAfterSeconds: 60, daily: false }));
    expect(await runMessageSync({ queue, account, send, now })).toEqual({ sent: 0, retryAt: now() + 60_000 });
    expect(send).toHaveBeenCalledOnce();
    // Trop tôt : rien n'est demandé au serveur.
    expect(await runMessageSync({ queue, account, send, now })).toEqual({ sent: 0, retryAt: now() + 60_000 });
    expect(send).toHaveBeenCalledOnce();
  });

  it("espace les essais sans réseau, et s'arrête quand il faut se reconnecter", async () => {
    const queue = await queueWith("a", "b");
    const offline = vi.fn(async (): Promise<SendOutcome> => ({ status: "offline" }));
    const report = await runMessageSync({ queue, account, send: offline, now, random: () => 0 });
    expect(report.retryAt).toBeGreaterThan(now());
    expect((await queue.all())[0]).toMatchObject({ attempts: 1, nextAttemptAt: report.retryAt });

    const later = () => report.retryAt! + 1;
    const login = vi.fn(async (): Promise<SendOutcome> => ({ status: "login" }));
    expect(await runMessageSync({ queue, account, send: login, now: later })).toEqual({ sent: 0, retryAt: null });
    expect(login).toHaveBeenCalledOnce();
  });

  it("respecte l'ordre : un message qui attend son heure retient les suivants", async () => {
    const queue = await queueWith("a", "b");
    const [first] = await queue.all();
    await queue.put({ ...first!, nextAttemptAt: now() + 5000 });
    const send = vi.fn(async () => sent);
    expect(await runMessageSync({ queue, account, send, now })).toEqual({ sent: 0, retryAt: now() + 5000 });
    expect(send).not.toHaveBeenCalled();
  });

  it("ne demande rien quand la file est vide", async () => {
    const send = vi.fn();
    const ask = vi.fn(account);
    expect(await runMessageSync({ queue: createMessageQueue({ factory }), account: ask, send })).toEqual({
      sent: 0,
      retryAt: null,
    });
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("envoi de l'appareil", () => {
  const mine = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a02";
  const theirs = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a03";
  type Pair = Awaited<ReturnType<typeof createKeyPair>>;
  type People = { awa: Pair; ousmane: Pair };

  async function withServer(run: (sent: () => Record<string, string> | undefined, people: People) => Promise<void>) {
    vi.stubGlobal("indexedDB", factory);
    const awa = await createKeyPair();
    const ousmane = await createKeyPair();
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const data = String(input).endsWith("/keys")
        ? { mine, other: { id: theirs, publicKey: ousmane.publicKey } }
        : { id: "m" };
      return new Response(JSON.stringify({ data }), { status: init?.method === "POST" ? 201 : 200 });
    });
    vi.stubGlobal("fetch", fetcher);
    try {
      const posted = () => {
        const call = fetcher.mock.calls.find(([, init]) => init?.method === "POST");
        if (!call) return undefined;
        expect(call[0]).toBe("/api/conversations/c1/messages");
        expect(new Headers(call[1]!.headers).get(OWNER_HEADER)).toBe("awa");
        return JSON.parse(call[1]!.body as string) as Record<string, string>;
      };
      await run(posted, { awa, ousmane });
    } finally {
      vi.unstubAllGlobals();
    }
  }

  it("chiffre au moment de partir, au nom de la personne qui a écrit le message", async () => {
    await withServer(async (posted, { awa, ousmane }) => {
      const privateKey = await importPrivateKey(awa.privateKey);
      await createKeyStore().save({ keyId: mine, userId: "awa", publicKey: awa.publicKey, privateKey, pendingCode: null });
      const { syncMessageQueue } = await import("@/lib/offline/message-sync");
      await createMessageQueue().add(message("a"));
      expect(await syncMessageQueue(account)).toEqual({ sent: 1, retryAt: null });

      const body = posted()!;
      expect(body).toMatchObject({ client_id: "a", sender_key: mine, recipient_key: theirs });
      expect(JSON.stringify(body)).not.toContain("texte a");
      // La personne d'en face, et elle seule avec l'auteur, l'ouvre.
      const context = { conversationId: "c1", authorId: "awa", clientId: "a" };
      const sealed = { version: 1, salt: body.salt!, iv: body.iv!, senderKey: mine, recipientKey: theirs };
      const key = await deriveMessageKey(await importPrivateKey(ousmane.privateKey), awa.publicKey, body.salt!, context);
      expect(await openWithMessageKey(body.content!, sealed, context, key)).toBe("texte a");
    });
  });

  it("garde le message tant que l'appareil n'a pas la clé, sans rien envoyer", async () => {
    await withServer(async (posted) => {
      const { syncMessageQueue } = await import("@/lib/offline/message-sync");
      await createMessageQueue().add(message("a"));
      expect(await syncMessageQueue(account)).toEqual({ sent: 0, retryAt: null });
      expect(posted()).toBeUndefined();
      expect(await createMessageQueue().all()).toHaveLength(1);
    });
  });
});
