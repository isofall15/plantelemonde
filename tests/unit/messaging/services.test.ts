// @vitest-environment node
// Les services de la messagerie, sans base ni réseau : ce qu'ils demandent à la base, ce qu'ils
// rendent au navigateur et comment ils refusent. Les règles elles-mêmes sont dans
// tests/integration/db/messaging.test.ts.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { messagingLimits } from "@/constants/messaging";
import type { CurrentUser } from "@/lib/auth/current-user";
import { decodeSocialCursor, encodeSocialCursor } from "@/lib/social/cursor";

const flags = vi.hoisted(() => ({ marketplace: false, social: true, messaging: true }));
const db = vi.hoisted(() => ({
  rpc: vi.fn<(name: string, args: unknown) => unknown>(),
  answers: new Map<string, unknown>(),
  calls: [] as { table: string; method: string; args: unknown[] }[],
}));
const fake = vi.hoisted(() => () => ({
  from: (table: string) => {
    const query: Record<string, unknown> = {
      then: (resolve: (value: unknown) => unknown) => resolve(db.answers.get(table) ?? { data: [], error: null }),
    };
    for (const method of ["select", "eq", "or", "order", "limit"]) {
      query[method] = (...args: unknown[]) => {
        db.calls.push({ table, method, args });
        return query;
      };
    }
    return query;
  },
  rpc: (name: string, args: unknown) => Promise.resolve(db.rpc(name, args)),
  storage: {
    from: (bucket: string) => ({
      getPublicUrl: (path: string) => ({ data: { publicUrl: `https://fichiers.test/${bucket}/${path}` } }),
    }),
  },
}));

vi.mock("@/constants/features", () => ({ features: flags }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabase: () => fake() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: async () => fake() }));

const { actOnConversation, listConversations, setBlock, startConversation, viewConversation } = await import(
  "@/services/messaging/conversations"
);
const { openThread, readThread, sendMessage } = await import("@/services/messaging/messages");
const { fromMessagingDatabase } = await import("@/services/messaging/errors");

const id = (n: number) => `0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a${String(n).padStart(2, "0")}`;
const user = { id: id(10), status: "active", roles: ["user"] } as unknown as CurrentUser;
const WHEN = "2026-12-20T10:00:00.123456+00:00";

const ok = (data: unknown) => ({ data, error: null });
const refused = (code: string) => ({ data: null, error: { code, message: "refus" } });

const row = (n: number, extra: object = {}) => ({
  id: id(n),
  other_id: id(20),
  first_name: "Ousmane",
  last_name: "Sow",
  avatar_path: `avatars/${n}.webp`,
  last_content: "Salut",
  last_author_id: id(20),
  last_at: WHEN,
  unread: 1,
  last_client_id: id(50),
  last_sealed: null,
  last_peer_key: null,
  ...extra,
});

const sealed = { version: 1, salt: "sel", iv: "vecteur", senderKey: id(61), recipientKey: id(62) };
const envelope = {
  client_id: id(2),
  content: "Y2hpZmZyw6k=",
  salt: "sel",
  iv: "vecteur",
  sender_key: id(61),
  recipient_key: id(62),
};

const view = {
  id: id(1),
  other_id: id(20),
  first_name: "Ousmane",
  last_name: null,
  avatar_path: null,
  other_active: true,
  archived: false,
  blocked_by_me: false,
  blocked_me: false,
  muted: false,
  my_key: id(61),
  other_key: id(62),
  keys: { [id(61)]: "publique-a", [id(62)]: "publique-b" },
};

beforeEach(() => {
  flags.messaging = true;
  db.answers.clear();
  db.calls.length = 0;
  db.rpc.mockReset();
});

describe("fonctionnalité coupée", () => {
  it("tout répond comme si la messagerie n'existait pas", async () => {
    flags.messaging = false;
    const calls = [
      () => listConversations(),
      () => viewConversation(id(1)),
      () => startConversation(user, id(20)),
      () => actOnConversation(user, id(1), "read"),
      () => setBlock(user, { user_id: id(20), blocked: true }),
      () => readThread(user, id(1)),
      () => sendMessage(user, id(1), envelope),
    ];
    for (const call of calls) await expect(call()).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(db.rpc).not.toHaveBeenCalled();
  });
});

describe("liste des conversations", () => {
  it("rend le nom, la photo et le dernier message, sans les colonnes de la base", async () => {
    db.rpc.mockReturnValue(ok([row(1), row(2, { last_content: null, avatar_path: null }), row(3, { last_author_id: user.id })]));
    const page = await listConversations();

    expect(page.nextCursor).toBeNull();
    expect(page.items[0]).toEqual({
      id: id(1),
      other: { id: id(20), name: "Ousmane Sow", avatar: "https://fichiers.test/avatars/avatars/1.webp" },
      lastMessage: { content: "Salut", mine: false, clientId: id(50), sealed: null, peerKey: null },
      lastAt: WHEN,
      unread: 1,
    });
    expect(page.items[1]).toMatchObject({ lastMessage: null, other: { avatar: null } });
    expect(page.items[2]!.lastMessage).toEqual({
      content: "Salut",
      mine: true,
      clientId: id(50),
      sealed: null,
      peerKey: null,
    });
    expect(db.rpc).toHaveBeenCalledWith("conversation_list", {
      p_archived: false,
      p_limit: messagingLimits.conversationsPageSize + 1,
    });
  });

  it("donne un curseur quand il y en a d'autres, et le reprend ; un curseur illisible ramène au début", async () => {
    const many = Array.from({ length: messagingLimits.conversationsPageSize + 1 }, (_, index) => row(index));
    db.rpc.mockReturnValue(ok(many));
    const page = await listConversations({ archived: true });
    expect(page.items).toHaveLength(messagingLimits.conversationsPageSize);
    const last = many[messagingLimits.conversationsPageSize - 1]!;
    expect(decodeSocialCursor(page.nextCursor!)).toEqual([WHEN, last.id]);

    await listConversations({ cursor: page.nextCursor! });
    expect(db.rpc).toHaveBeenLastCalledWith("conversation_list", expect.objectContaining({ p_after_id: last.id }));
    await listConversations({ cursor: "n-importe-quoi" });
    expect(db.rpc).toHaveBeenLastCalledWith("conversation_list", {
      p_archived: false,
      p_limit: messagingLimits.conversationsPageSize + 1,
    });
  });

  it("rend de quoi ouvrir un dernier message chiffré", async () => {
    db.rpc.mockReturnValue(ok([row(1, { last_content: "Y2hpZmZyw6k=", last_sealed: sealed, last_peer_key: "publique-b" })]));
    expect((await listConversations()).items[0]!.lastMessage).toMatchObject({ sealed, peerKey: "publique-b" });
  });

  it("laisse passer une panne en erreur de service", async () => {
    db.rpc.mockReturnValue(refused("XX000"));
    await expect(listConversations()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

describe("une conversation", () => {
  it("dit avec qui elle se tient et si l'on peut écrire", async () => {
    db.rpc.mockReturnValue(ok(view));
    expect(await viewConversation(id(1))).toEqual({
      id: id(1),
      other: { id: id(20), name: "Ousmane", avatar: null, active: true },
      archived: false,
      blockedByMe: false,
      blockedMe: false,
      muted: false,
      keys: { mine: id(61), other: { id: id(62), publicKey: "publique-b" } },
      publicKeys: { [id(61)]: "publique-a", [id(62)]: "publique-b" },
    });
  });

  it("ne propose aucune clé à qui écrire tant que l'autre n'en a pas", async () => {
    db.rpc.mockReturnValue(ok({ ...view, my_key: null, other_key: null, keys: {} }));
    expect((await viewConversation(id(1))).keys).toEqual({ mine: null, other: null });
  });

  it("répond « introuvable » quand la base ne rend rien", async () => {
    db.rpc.mockReturnValue(ok(null));
    await expect(viewConversation(id(1))).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await openThread(user, id(1))).toBeNull();
    db.rpc.mockReturnValue(refused("XX000"));
    await expect(openThread(user, id(1))).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("rend les messages du plus ancien au plus récent, et dit d'où remonter", async () => {
    db.rpc.mockReturnValue(ok(view));
    const size = messagingLimits.messagesPageSize;
    // La base les rend du plus récent au plus ancien.
    const rows = Array.from({ length: size + 1 }, (_, index) => ({
      id: id(99 - index),
      client_id: id(50),
      author_id: index % 2 === 0 ? user.id : id(20),
      content: `n° ${size - index}`,
      created_at: WHEN,
      cipher_version: null,
      salt: null,
      iv: null,
      sender_key: null,
      recipient_key: null,
    }));
    db.answers.set("messages", ok(rows));
    const thread = await readThread(user, id(1));

    expect(thread.page.messages).toHaveLength(size);
    expect(thread.page.messages.at(-1)).toMatchObject({ content: `n° ${size}`, mine: true, clientId: id(50) });
    expect(decodeSocialCursor(thread.page.olderCursor!)).toEqual([WHEN, rows[size - 1]!.id]);
    expect(db.calls).toContainEqual({ table: "messages", method: "limit", args: [size + 1] });

    await readThread(user, id(1), encodeSocialCursor([WHEN, id(5)]));
    expect(db.calls.some((call) => call.method === "or" && String(call.args[0]).includes(id(5)))).toBe(true);
  });

  it("refuse un curseur illisible, et signale une lecture en panne", async () => {
    db.rpc.mockReturnValue(ok(view));
    await expect(readThread(user, id(1), "abîmé")).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    db.answers.set("messages", refused("XX000"));
    await expect(readThread(user, id(1))).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

describe("écritures", () => {
  it("disent à la base qui agit, jamais ce que le navigateur annonce", async () => {
    db.rpc.mockReturnValue(ok(id(1)));
    expect(await startConversation(user, id(20))).toEqual({ id: id(1) });
    expect(db.rpc).toHaveBeenLastCalledWith("start_conversation", { p_actor_id: user.id, p_other_id: id(20) });

    db.rpc.mockReturnValue(ok(true));
    await actOnConversation(user, id(1), "read");
    expect(db.rpc).toHaveBeenLastCalledWith("read_conversation", { p_actor_id: user.id, p_conversation_id: id(1) });
    await actOnConversation(user, id(1), "archive");
    expect(db.rpc).toHaveBeenLastCalledWith("file_conversation", {
      p_actor_id: user.id,
      p_conversation_id: id(1),
      p_action: "archive",
    });

    db.rpc.mockReturnValue(ok(null));
    await setBlock(user, { user_id: id(20), blocked: false });
    expect(db.rpc).toHaveBeenLastCalledWith("set_block", { p_actor_id: user.id, p_other_id: id(20), p_blocked: false });
  });

  it("répondent « introuvable » pour la conversation d'autrui", async () => {
    db.rpc.mockReturnValue(ok(false));
    await expect(actOnConversation(user, id(1), "delete")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rendent le message envoyé, tel qu'il est gardé : chiffré", async () => {
    db.rpc.mockReturnValue(ok([{ id: id(30), created_at: WHEN }]));
    expect(await sendMessage(user, id(1), envelope)).toEqual({
      id: id(30),
      clientId: id(2),
      mine: true,
      content: envelope.content,
      createdAt: WHEN,
      sealed,
    });
    expect(db.rpc).toHaveBeenLastCalledWith("send_message", {
      p_actor_id: user.id,
      p_conversation_id: id(1),
      p_client_id: id(2),
      p_content: envelope.content,
      p_salt: "sel",
      p_iv: "vecteur",
      p_sender_key: id(61),
      p_recipient_key: id(62),
    });
    db.rpc.mockReturnValue(ok([]));
    await expect(sendMessage(user, id(1), envelope)).rejects.toMatchObject({ code: "INTERNAL" });
  });

  it("font passer chaque refus de la base", async () => {
    db.rpc.mockReturnValue(refused("PL451"));
    for (const call of [
      () => startConversation(user, id(20)),
      () => actOnConversation(user, id(1), "read"),
      () => setBlock(user, { user_id: id(20), blocked: true }),
      () => sendMessage(user, id(1), envelope),
    ]) {
      await expect(call()).rejects.toMatchObject({ code: "FORBIDDEN", fields: ["messaging.blocked"] });
    }
  });
});

describe("refus de la base", () => {
  it.each([
    ["PL423", "FORBIDDEN", ["messaging.muted"]],
    ["PL412", "CONFLICT", ["messaging.keys"]],
    ["PL451", "FORBIDDEN", ["messaging.blocked"]],
    ["PL429", "RATE_LIMITED", ["messaging.daily"]],
  ])("%s devient %s avec de quoi l'expliquer", (code, expected, fields) => {
    expect(fromMessagingDatabase({ code })).toMatchObject({ code: expected, fields });
  });

  it("dit d'attendre une minute après trop de messages, et traduit le reste comme ailleurs", () => {
    expect(fromMessagingDatabase({ code: "PL428" })).toMatchObject({ code: "RATE_LIMITED", retryAfterSeconds: 60 });
    expect(fromMessagingDatabase({ code: "PL404" })).toMatchObject({ code: "NOT_FOUND" });
    expect(fromMessagingDatabase({ code: "42501" })).toMatchObject({ code: "FORBIDDEN" });
    expect(fromMessagingDatabase({ code: null })).toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});
