// Les règles de la messagerie dans le navigateur : ce que devient un envoi, l'avertissement sur les
// adresses, la réunion de ce qui est affiché et de ce qui arrive, le titre de la page.
import { afterEach, describe, expect, it, vi } from "vitest";

import { messagingLimits } from "@/constants/messaging";
import { containsLink } from "@/lib/messaging/links";
import { mergeConversations, mergeMessages } from "@/lib/messaging/merge";
import { postMessage } from "@/lib/messaging/send";
import { announceMessages, MESSAGES_SIGNAL, realtimeStatus } from "@/lib/messaging/signals";
import type { ConversationSummary, Message } from "@/lib/messaging/types";
import { announceMessageQueue, announceOutbox, subscribeOutbox, unsentCount, unsentMessageCount } from "@/lib/offline/events";
import { watchChannel } from "@/lib/social/realtime";
import { conversationActionSchema, messageText, messagingPageSchema, sendMessageSchema } from "@/lib/validations/messaging";
import { withCount } from "@/hooks/use-title-count";

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const answer = (status: number, body: object) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));
const failure = (code: string, extra: object = {}) => ({ error: { code, ...extra } });

const envelope = {
  client_id: "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a01",
  content: "Q2hpZmZyw6lDaGlmZnLDqUNoaWZmcsOp",
  salt: "c2VsLWRlLXNlaXplLW9jdA==",
  iv: "dmVjdGV1ci1kZS1k",
  sender_key: "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a02",
  recipient_key: "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a03",
};
const post = () => postMessage("c1", envelope);

describe("ce que devient un envoi", () => {
  it("rend le message enregistré", async () => {
    answer(201, { data: { id: "m1" } });
    expect(await post()).toEqual({ status: "sent", message: { id: "m1" } });
  });

  it.each([
    [500, "INTERNAL"],
    [503, "SERVICE_UNAVAILABLE"],
  ])("garde pour plus tard après une panne (%i)", async (status, code) => {
    answer(status, failure(code));
    expect(await post()).toEqual({ status: "offline" });
  });

  it("garde pour plus tard quand le réseau est coupé", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("coupure"))));
    expect(await post()).toEqual({ status: "offline" });
  });

  it("dit combien attendre, et reconnaît le plafond du jour", async () => {
    answer(429, failure("RATE_LIMITED", { retryAfterSeconds: 3600, fields: ["messaging.daily"] }));
    expect(await post()).toEqual({ status: "slow", retryAfterSeconds: 3600, daily: true });
    answer(429, failure("RATE_LIMITED"));
    expect(await post()).toEqual({ status: "slow", retryAfterSeconds: 60, daily: false });
  });

  it.each([
    [401, "UNAUTHENTICATED"],
    [409, "ACCOUNT_MISMATCH"],
  ])("demande de se reconnecter (%i)", async (status, code) => {
    answer(status, failure(code));
    expect(await post()).toEqual({ status: "login" });
  });

  it.each([
    [403, "FORBIDDEN", ["messaging.blocked"], "blocked"],
    [403, "FORBIDDEN", ["messaging.muted"], "muted"],
    [409, "CONFLICT", [], "other"],
    [404, "NOT_FOUND", [], "gone"],
    [403, "ACCOUNT_SUSPENDED", [], "other"],
  ])("dit pourquoi un envoi est refusé (%i %s %j)", async (status, code, fields, reason) => {
    answer(status, failure(code, { fields }));
    expect(await post()).toEqual({ status: "refused", reason });
  });

  it("demande de relire les clés quand l'une a changé", async () => {
    answer(409, failure("CONFLICT", { fields: ["messaging.keys"] }));
    expect(await post()).toEqual({ status: "stale" });
  });
});

describe("adresses dans un message", () => {
  it.each([
    "Regarde https://exemple.sn/plant",
    "va sur www.exemple.com",
    "promo sur mes-plants.shop.sn",
    "HTTP://EXEMPLE.ORG",
  ])("prévient pour « %s »", (content) => expect(containsLink(content)).toBe(true));

  it.each(["Bonjour, à demain.", "J'ai planté 3 arbres.Ils vont bien.", "rendez-vous à 10h30"])(
    "ne prévient pas pour « %s »",
    (content) => expect(containsLink(content)).toBe(false),
  );
});

const at = (n: number, extra: Partial<Message> = {}): Message => ({
  id: `m${n}`,
  clientId: `c${n}`,
  mine: false,
  content: String(n),
  createdAt: `2026-12-23T10:${String(n).padStart(2, "0")}:00Z`,
  sealed: null,
  ...extra,
});

describe("réunir les messages", () => {
  it("ajoute les nouveaux sans doublon et garde l'historique déjà remonté", () => {
    const merged = mergeMessages([at(1), at(2), at(3)], { messages: [at(2), at(3), at(4)], olderCursor: "x" });
    expect(merged.gap).toBe(false);
    expect(merged.messages.map((message) => message.id)).toEqual(["m1", "m2", "m3", "m4"]);
  });

  it("retire ce que le serveur ne rend plus au milieu de la page", () => {
    const merged = mergeMessages([at(1), at(2), at(3), at(4)], { messages: [at(2), at(4)], olderCursor: null });
    expect(merged.messages.map((message) => message.id)).toEqual(["m1", "m2", "m4"]);
  });

  it("garde un message tout juste envoyé que la page ne connaît pas encore", () => {
    const merged = mergeMessages([at(1), at(5, { mine: true })], { messages: [at(1)], olderCursor: null });
    expect(merged.messages.map((message) => message.id)).toEqual(["m1", "m5"]);
    expect(mergeMessages([at(1)], { messages: [], olderCursor: null }).messages).toEqual([at(1)]);
  });

  it("repart de la page quand trop de messages sont arrivés pour raccorder", () => {
    const merged = mergeMessages([at(1)], { messages: [at(40), at(41)], olderCursor: "x" });
    expect(merged).toEqual({ messages: [at(40), at(41)], gap: true });
  });
});

it("remonte en tête les conversations qui bougent", () => {
  const conversation = (id: string, lastAt: string, unread = 0): ConversationSummary => ({
    id,
    other: { id: "o", name: "O", avatar: null },
    lastMessage: null,
    lastAt,
    unread,
  });
  const merged = mergeConversations(
    [conversation("a", "2026-12-23T10:00:00Z"), conversation("b", "2026-12-22T10:00:00Z")],
    [conversation("b", "2026-12-23T11:00:00Z", 2)],
  );
  expect(merged.map((item) => [item.id, item.unread])).toEqual([["b", 2], ["a", 0]]);
});

describe("signaux et compteurs", () => {
  it("annonce un message dans la page, et l'état du temps réel une fois par changement", () => {
    const heard = vi.fn();
    window.addEventListener(MESSAGES_SIGNAL, heard);
    announceMessages();
    window.removeEventListener(MESSAGES_SIGNAL, heard);
    expect(heard).toHaveBeenCalledOnce();

    const changed = vi.fn();
    const stop = realtimeStatus.subscribe(changed);
    realtimeStatus.set(true);
    realtimeStatus.set(true);
    expect(realtimeStatus.get()).toBe(true);
    realtimeStatus.set(false);
    stop();
    realtimeStatus.set(true);
    realtimeStatus.set(false);
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it("branche le signal des messages en plus de celui des nouvelles", () => {
    const events: string[] = [];
    const channel = {
      on: vi.fn((_type: string, filter: { event: string }) => {
        events.push(filter.event);
        return channel;
      }),
      subscribe: vi.fn(),
    };
    watchChannel({ channel: () => channel, removeChannel: vi.fn() }, "n:1", {
      onSignal: () => {},
      onStatus: () => {},
      onMessage: () => {},
    });
    expect(events.sort()).toEqual(["message", "notification"]);
  });

  it("compte ensemble les arbres et les messages en attente", () => {
    const listener = vi.fn();
    const stop = subscribeOutbox(listener);
    announceOutbox(2);
    announceMessageQueue(3);
    expect([unsentCount(), unsentMessageCount()]).toEqual([5, 3]);
    expect(listener).toHaveBeenCalledTimes(2);
    announceMessageQueue(0);
    expect(unsentCount()).toBe(2);
    stop();
    announceOutbox(0);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("écrit le nombre de nouvelles devant le titre, sans le répéter", () => {
    expect(withCount("Mes messages", 3)).toBe("(3) Mes messages");
    expect(withCount("(3) Mes messages", 120)).toBe("(99+) Mes messages");
    expect(withCount("(99+) Mes messages", 0)).toBe("Mes messages");
    expect(withCount("(2026) Bilan", 1)).toBe("(1) Bilan");
  });
});

describe("saisies", () => {
  const issue = (content: unknown) => messageText.safeParse(content).error?.issues[0]?.message;

  it("refuse un message vide ou trop long, en comptant un emoji pour un caractère", () => {
    expect(issue("  \n ")).toBe("required");
    expect(issue(undefined)).toBe("required");
    expect(issue("a".repeat(messagingLimits.messageMax + 1))).toBe("tooLong");
    expect(issue("🌍".repeat(messagingLimits.messageMax))).toBeUndefined();
  });

  it("ne laisse partir que du chiffré : ni texte en clair, ni champ de trop", () => {
    expect(sendMessageSchema.safeParse(envelope).success).toBe(true);
    const plain = { client_id: envelope.client_id, content: "Bonjour, rendez-vous mardi matin" };
    expect(sendMessageSchema.safeParse(plain).success).toBe(false);
    expect(sendMessageSchema.safeParse({ ...envelope, content: plain.content }).success).toBe(false);
    expect(sendMessageSchema.safeParse({ ...envelope, author_id: envelope.sender_key }).success).toBe(false);
  });

  it("refuse une action inconnue, et ignore une page illisible", () => {
    expect(conversationActionSchema.safeParse({ action: "purge" }).success).toBe(false);
    expect(messagingPageSchema.parse({ archives: "oui", suite: ["a"] })).toEqual({ archives: undefined, suite: undefined });
  });
});
