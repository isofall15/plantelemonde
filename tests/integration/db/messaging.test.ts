/**
 * La messagerie dans la base : personne ne lit la conversation d'autrui, personne n'écrit depuis le
 * navigateur, le blocage tient, un message renvoyé n'est enregistré qu'une fois, les plafonds et la
 * mise en sourdine s'appliquent.
 */
import { randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import {
  anonClient,
  cleanup,
  closePool,
  createActor,
  expectPermissionDenied,
  service,
  sql,
  type Actor,
} from "./helpers/db";

let awa: Actor;
let ousmane: Actor;
/** Un tiers : il ne doit rien voir, même en connaissant les identifiants. */
let binta: Actor;
let moderator: Actor;
let others: Actor[];

beforeAll(async () => {
  [awa, ousmane, binta, moderator] = await Promise.all([
    createActor(),
    createActor(),
    createActor(),
    createActor(["moderator"]),
  ]);
  others = await Promise.all([createActor(), createActor()]);
  for (const actor of [awa, ousmane, binta, moderator, ...others]) expect((await giveKey(actor)).error).toBeNull();
});

const everyone = () => [awa, ousmane, binta, moderator, ...others].map((actor) => actor.id);

afterEach(async () => {
  const ids = everyone();
  await sql("delete from public.conversations where user_low = any($1::uuid[]) or user_high = any($1::uuid[])", [ids]);
  await sql("delete from public.user_blocks where blocker_id = any($1::uuid[])", [ids]);
  await sql("delete from public.reports where reporter_id = any($1::uuid[])", [ids]);
  await sql("delete from public.notifications where user_id = any($1::uuid[])", [ids]);
  await sql("update public.profiles set status = 'active' where id = any($1::uuid[])", [ids]);
});

afterAll(async () => {
  await cleanup();
  await closePool();
});

/** La clé en cours de chacun. La base n'en vérifie que la forme : le serveur vérifie la courbe. */
const keyOf = new Map<string, string>();

async function giveKey(of: Actor, replace = true) {
  const keyId = randomUUID();
  const result = await service.rpc("set_messaging_key", {
    p_actor_id: of.id,
    p_key_id: keyId,
    p_public_key: `${"A".repeat(87)}=`,
    p_wrapped_key: "B".repeat(200),
    p_salt: `${"C".repeat(22)}==`,
    p_iv: "D".repeat(16),
    p_iterations: 600_000,
    p_replace: replace,
  });
  if (!result.error) keyOf.set(of.id, keyId);
  return { keyId, error: result.error };
}

// La base ne lit pas les messages : un « texte chiffré » de test est son étiquette, complétée.
const opaque = (label: string) => label.padEnd(24, "=");
const label = (content: string) => content.replace(/=+$/, "");
const envelope = { p_salt: `${"E".repeat(22)}==`, p_iv: "F".repeat(16) };
const messageKey = `${"G".repeat(43)}=`;

const start = (by: Actor, other: Actor) => service.rpc("start_conversation", { p_actor_id: by.id, p_other_id: other.id });

async function conversation(by: Actor = awa, other: Actor = ousmane): Promise<string> {
  const { data, error } = await start(by, other);
  expect(error).toBeNull();
  return data!;
}

async function send(by: Actor, id: string, content = `Bonjour ${randomUUID()}`, clientId: string = randomUUID()) {
  const [other] = await sql<{ user_id: string }>(
    "select user_id from public.conversation_participants where conversation_id = $1 and user_id <> $2",
    [id, by.id],
  );
  return service.rpc("send_message", {
    p_actor_id: by.id,
    p_conversation_id: id,
    p_client_id: clientId,
    p_content: opaque(content),
    ...envelope,
    p_sender_key: keyOf.get(by.id) ?? randomUUID(),
    p_recipient_key: (other && keyOf.get(other.user_id)) ?? randomUUID(),
  });
}

async function said(by: Actor, id: string, content?: string) {
  const { data, error } = await send(by, id, content);
  expect(error).toBeNull();
  return data![0]!.id;
}

/** Des messages posés directement, datés un peu avant maintenant : pour atteindre un plafond. */
const seed = (by: Actor, id: string, count: number, minutesAgo: number) =>
  sql(
    `insert into public.messages (conversation_id, author_id, client_id, content, created_at)
     select $1, $2, gen_random_uuid(), 'message ' || n, now() - make_interval(mins => $4) - make_interval(secs => n)
       from generate_series(1, $3) as n`,
    [id, by.id, count, minutesAgo],
  );

const list = async (of: Actor, args: { p_archived?: boolean; p_after_at?: string; p_after_id?: string; p_limit?: number } = {}) => {
  const { data, error } = await of.client.rpc("conversation_list", args);
  expect(error).toBeNull();
  return data!.map((row) => ({ ...row, last_content: row.last_content && label(row.last_content) }));
};

const view = async (of: Actor, id: string) => {
  const { data, error } = await of.client.rpc("conversation_view", { p_conversation_id: id });
  expect(error).toBeNull();
  return data as Record<string, unknown> | null;
};

const readable = async (of: Actor, id: string) => {
  const { data, error } = await of.client.from("messages").select("content").eq("conversation_id", id).order("created_at");
  expect(error).toBeNull();
  return data!.map((row) => label(row.content));
};

const news = (of: Actor) =>
  sql<{ type: string; payload: Record<string, unknown>; is_read: boolean }>(
    "select type, payload, is_read from public.notifications where user_id = $1 order by created_at",
    [of.id],
  );

const report = (by: Actor, type: "message" | "profile", id: string) =>
  service.rpc("file_report", {
    p_actor_id: by.id,
    p_target_type: type,
    p_target_id: id,
    p_reason: "insult",
    ...(type === "message" ? { p_message_key: messageKey } : {}),
  });

const resolve = (type: "message" | "profile", target: string, action: string) =>
  service.rpc("resolve_reports", { p_actor_id: moderator.id, p_target_type: type, p_target_id: target, p_action: action });

describe("isolation des conversations", () => {
  it("un tiers, même avec l'identifiant exact, ne lit rien", async () => {
    const id = await conversation();
    await said(awa, id, "Rendez-vous mardi à la pépinière");

    for (const intruder of [binta, moderator]) {
      expect(await readable(intruder, id)).toEqual([]);
      expect((await intruder.client.from("conversations").select("*").eq("id", id)).data).toEqual([]);
      expect((await intruder.client.from("conversation_participants").select("*").eq("conversation_id", id)).data).toEqual([]);
      expect(await view(intruder, id)).toBeNull();
      expect(await list(intruder)).toEqual([]);
      // Ni par jointure depuis les conversations.
      const joined = await intruder.client.from("conversations").select("id, messages(content)").eq("id", id);
      expect(joined.data).toEqual([]);
    }

    const visitor = anonClient();
    for (const table of ["conversations", "conversation_participants", "messages", "user_blocks"] as const) {
      expectPermissionDenied((await visitor.from(table).select("*").limit(1)).error);
    }
    expectPermissionDenied((await visitor.rpc("conversation_list")).error);
    expectPermissionDenied((await visitor.rpc("conversation_view", { p_conversation_id: id })).error);
  });

  it("chaque participant lit les messages, mais pas la ligne de l'autre", async () => {
    const id = await conversation();
    await said(awa, id, "Salut");
    await said(ousmane, id, "Salut à toi");

    expect(await readable(awa, id)).toEqual(["Salut", "Salut à toi"]);
    expect(await readable(ousmane, id)).toEqual(["Salut", "Salut à toi"]);
    const rows = await awa.client.from("conversation_participants").select("user_id").eq("conversation_id", id);
    expect(rows.data).toEqual([{ user_id: awa.id }]);
  });

  it("rien ne s'écrit depuis le navigateur, ni en son nom ni au nom d'un autre", async () => {
    const id = await conversation();
    const message = await said(awa, id);

    const forged = { conversation_id: id, author_id: ousmane.id, client_id: randomUUID(), content: "faux" };
    for (const client of [awa.client, binta.client, anonClient()]) {
      expectPermissionDenied((await client.from("messages").insert(forged)).error);
      expectPermissionDenied((await client.from("messages").update({ content: "faux" }).eq("id", message)).error);
      expectPermissionDenied((await client.from("messages").delete().eq("id", message)).error);
      expectPermissionDenied((await client.from("user_blocks").insert({ blocker_id: ousmane.id, blocked_id: awa.id })).error);
    }
    // Les fonctions d'écriture sont réservées au serveur : l'appelant ne choisit pas qui il est.
    expectPermissionDenied(
      (
        await binta.client.rpc("send_message", {
          p_actor_id: awa.id,
          p_conversation_id: id,
          p_client_id: randomUUID(),
          p_content: opaque("faux"),
          ...envelope,
          p_sender_key: keyOf.get(awa.id)!,
          p_recipient_key: keyOf.get(ousmane.id)!,
        })
      ).error,
    );
    expectPermissionDenied((await binta.client.rpc("start_conversation", { p_actor_id: awa.id, p_other_id: binta.id })).error);
    expectPermissionDenied((await binta.client.rpc("set_block", { p_actor_id: awa.id, p_other_id: ousmane.id, p_blocked: true })).error);
  });

  it("le serveur lui-même refuse d'écrire dans une conversation dont la personne n'est pas", async () => {
    const id = await conversation();
    expect((await send(binta, id)).error?.code).toBe("PL404");
    expect((await service.rpc("read_conversation", { p_actor_id: binta.id, p_conversation_id: id })).data).toBe(false);
    const filed = await service.rpc("file_conversation", { p_actor_id: binta.id, p_conversation_id: id, p_action: "delete" });
    expect(filed.data).toBe(false);
  });
});

describe("ouverture d'une conversation", () => {
  it("une seule par couple, quel que soit celui qui écrit le premier, même à deux en même temps", async () => {
    const [first, second] = await Promise.all([start(awa, ousmane), start(ousmane, awa)]);
    expect(first.error).toBeNull();
    expect(second.error).toBeNull();
    expect(first.data).toBe(second.data);
    expect(await sql("select 1 from public.conversation_participants where conversation_id = $1", [first.data])).toHaveLength(2);
  });

  it("refuse soi-même, une personne inconnue ou suspendue, et l'appel d'un compte suspendu", async () => {
    expect((await start(awa, awa)).error?.code).toBe("PL404");
    expect((await service.rpc("start_conversation", { p_actor_id: awa.id, p_other_id: randomUUID() })).error?.code).toBe("PL404");
    await sql("update public.profiles set status = 'suspended' where id = $1", [ousmane.id]);
    expect((await start(awa, ousmane)).error?.code).toBe("PL404");
    expect((await start(ousmane, awa)).error?.code).toBe("42501");
  });

  it("limite les nouvelles conversations à dix par jour", async () => {
    const strangers = await Promise.all(Array.from({ length: 11 }, () => createActor()));
    for (const stranger of strangers.slice(0, 10)) await conversation(awa, stranger);
    expect((await start(awa, strangers[10]!)).error?.code).toBe("PL429");
    // Une conversation déjà ouverte se retrouve toujours.
    expect((await start(awa, strangers[0]!)).error).toBeNull();
    await sql("delete from auth.users where id = any($1::uuid[])", [strangers.map((actor) => actor.id)]);
  });
});

describe("envoi", () => {
  it("un message renvoyé après une coupure n'est enregistré qu'une fois", async () => {
    const id = await conversation();
    const clientId = randomUUID();
    const first = await send(awa, id, "Je passe demain", clientId);
    const again = await send(awa, id, "Je passe demain", clientId);

    expect(again.error).toBeNull();
    expect(again.data).toEqual(first.data);
    expect(await readable(awa, id)).toEqual(["Je passe demain"]);
    expect(await news(ousmane)).toHaveLength(1);
    // Le même identifiant ne sert pas ailleurs.
    const elsewhere = await conversation(awa, binta);
    expect((await send(awa, elsewhere, "Autre chose", clientId)).error?.code).toBe("PL409");
  });

  const sealedSend = (id: string, extra: object) =>
    service.rpc("send_message", {
      p_actor_id: awa.id,
      p_conversation_id: id,
      p_client_id: randomUUID(),
      p_content: opaque("x"),
      ...envelope,
      p_sender_key: keyOf.get(awa.id)!,
      p_recipient_key: keyOf.get(ousmane.id)!,
      ...extra,
    });

  it("borne la taille du texte chiffré", async () => {
    const id = await conversation();
    expect((await sealedSend(id, { p_content: "a".repeat(23) })).error?.code).toBe("23514");
    expect((await sealedSend(id, { p_content: "a".repeat(5401) })).error?.code).toBe("23514");
    expect((await sealedSend(id, { p_content: "a".repeat(5400) })).error).toBeNull();
  });

  it("n'enregistre rien en clair, ni avec une clé qui n'est pas celle du moment", async () => {
    const id = await conversation();
    expect((await sealedSend(id, { p_salt: null })).error?.code).toBe("22023");
    // La clé d'un tiers, ou les deux inversées.
    expect((await sealedSend(id, { p_recipient_key: keyOf.get(binta.id)! })).error?.code).toBe("PL412");
    expect((await sealedSend(id, { p_sender_key: keyOf.get(ousmane.id)! })).error?.code).toBe("PL412");
    const stale = keyOf.get(ousmane.id)!;
    await giveKey(ousmane);
    expect((await sealedSend(id, { p_recipient_key: stale })).error?.code).toBe("PL412");
    expect((await sealedSend(id, {})).error).toBeNull();
  });

  it("limite à dix messages par minute", async () => {
    const id = await conversation();
    for (let i = 0; i < 10; i += 1) await said(awa, id);
    expect((await send(awa, id)).error?.code).toBe("PL428");
    // L'autre n'est pas freiné.
    expect((await send(ousmane, id)).error).toBeNull();
  });

  it("limite à deux cents messages par jour", async () => {
    const id = await conversation();
    await seed(awa, id, 200, 90);
    expect((await send(awa, id)).error?.code).toBe("PL429");
  });
});

describe("blocage", () => {
  const block = (by: Actor, other: Actor, blocked = true) =>
    service.rpc("set_block", { p_actor_id: by.id, p_other_id: other.id, p_blocked: blocked });

  it("coupe les envois dans les deux sens, et se lève", async () => {
    const id = await conversation();
    await said(awa, id);
    expect((await block(ousmane, awa)).error).toBeNull();
    expect((await block(ousmane, awa)).error).toBeNull();

    expect((await send(awa, id)).error?.code).toBe("PL451");
    expect((await send(ousmane, id)).error?.code).toBe("PL451");
    expect((await start(awa, ousmane)).error?.code).toBe("PL451");
    expect(await view(awa, id)).toMatchObject({ blocked_me: true, blocked_by_me: false });
    expect(await view(ousmane, id)).toMatchObject({ blocked_me: false, blocked_by_me: true });

    await block(ousmane, awa, false);
    expect((await send(awa, id)).error).toBeNull();
  });

  it("n'est lisible que par la personne qui bloque", async () => {
    await block(ousmane, awa);
    expect((await ousmane.client.from("user_blocks").select("blocked_id")).data).toEqual([{ blocked_id: awa.id }]);
    for (const other of [awa, binta, moderator]) {
      expect((await other.client.from("user_blocks").select("*")).data).toEqual([]);
    }
  });

  it("refuse de se bloquer soi-même", async () => {
    expect((await block(awa, awa)).error?.code).toBe("PL404");
  });
});

describe("liste, non-lus et classement", () => {
  it("compte exactement les messages non lus, sans compter les siens", async () => {
    const id = await conversation();
    await said(ousmane, id);
    await said(ousmane, id);
    await said(awa, id);
    await said(ousmane, id, "Dernier");

    expect(await list(awa)).toMatchObject([{ id, other_id: ousmane.id, unread: 3, last_content: "Dernier" }]);
    expect(await list(ousmane)).toMatchObject([{ id, other_id: awa.id, unread: 1 }]);

    expect((await service.rpc("read_conversation", { p_actor_id: awa.id, p_conversation_id: id })).data).toBe(true);
    expect(await list(awa)).toMatchObject([{ unread: 0 }]);
    await said(ousmane, id);
    expect(await list(awa)).toMatchObject([{ unread: 1 }]);
  });

  it("annonce une conversation une seule fois tant qu'elle n'est pas lue", async () => {
    const id = await conversation();
    await said(awa, id);
    await said(awa, id);
    expect(await news(ousmane)).toEqual([{ type: "message.received", payload: { conversation_id: id }, is_read: false }]);
    expect(await news(awa)).toEqual([]);

    await service.rpc("read_conversation", { p_actor_id: ousmane.id, p_conversation_id: id });
    expect(await news(ousmane)).toMatchObject([{ is_read: true }]);
    await said(awa, id);
    expect(await news(ousmane)).toHaveLength(2);
  });

  it("ne montre une conversation à l'autre qu'au premier message", async () => {
    const id = await conversation();
    expect(await list(awa)).toEqual([]);
    expect(await list(ousmane)).toEqual([]);
    await said(awa, id);
    expect(await list(ousmane)).toHaveLength(1);
  });

  it("se feuillette sans doublon ni oubli", async () => {
    const strangers = await Promise.all(Array.from({ length: 5 }, () => createActor()));
    for (const stranger of strangers) await giveKey(stranger);
    const ids = [];
    for (const stranger of strangers) {
      const id = await conversation(awa, stranger);
      await said(awa, id);
      ids.push(id);
    }

    const seen: string[] = [];
    let after: { p_after_at?: string; p_after_id?: string } = {};
    for (;;) {
      const page = await list(awa, { ...after, p_limit: 2 });
      if (page.length === 0) break;
      seen.push(...page.map((row) => row.id));
      after = { p_after_at: page.at(-1)!.last_at, p_after_id: page.at(-1)!.id };
    }
    expect(seen).toEqual([...ids].reverse());
    await sql("delete from auth.users where id = any($1::uuid[])", [strangers.map((actor) => actor.id)]);
  });

  it("archive et supprime de son côté seulement", async () => {
    const id = await conversation();
    await said(awa, id, "Avant");
    const file = (action: string) =>
      service.rpc("file_conversation", { p_actor_id: ousmane.id, p_conversation_id: id, p_action: action });

    await file("archive");
    expect(await list(ousmane)).toEqual([]);
    expect(await list(ousmane, { p_archived: true })).toHaveLength(1);
    expect(await list(awa)).toHaveLength(1);
    // Un nouveau message la ressort des archives.
    await said(awa, id, "Encore");
    expect(await list(ousmane)).toHaveLength(1);

    await file("delete");
    expect(await list(ousmane)).toEqual([]);
    expect(await readable(ousmane, id)).toEqual([]);
    expect(await readable(awa, id)).toEqual(["Avant", "Encore"]);
    await said(awa, id, "Après");
    expect(await readable(ousmane, id)).toEqual(["Après"]);
    expect(await list(ousmane)).toMatchObject([{ unread: 1, last_content: "Après" }]);
  });
});

describe("signalement, sourdine et modération", () => {
  it("ne laisse signaler qu'un message reçu", async () => {
    const id = await conversation();
    const message = await said(awa, id);
    expect((await report(awa, "message", message)).error?.code).toBe("PL404");
    expect((await report(binta, "message", message)).error?.code).toBe("PL404");
    expect((await report(ousmane, "message", message)).error).toBeNull();
  });

  it("exige la clé d'un message chiffré, et l'efface quand le signalement est traité", async () => {
    const id = await conversation();
    const message = await said(awa, id);
    const stored = () => sql("select message_key from public.reported_message_keys where message_id = $1", [message]);

    const bare = await service.rpc("file_report", {
      p_actor_id: ousmane.id,
      p_target_type: "message",
      p_target_id: message,
      p_reason: "insult",
    });
    expect(bare.error?.code).toBe("22023");
    expect(await stored()).toEqual([]);

    await report(ousmane, "message", message);
    await report(ousmane, "message", message);
    expect(await stored()).toEqual([{ message_key: messageKey }]);
    expect((await resolve("message", message, "warned")).data).toBe(1);
    expect(await stored()).toEqual([]);
  });

  it("met en pause un compte signalé par trois personnes, jusqu'à la décision de la modération", async () => {
    const id = await conversation();
    const message = await said(awa, id);
    await report(ousmane, "message", message);
    await report(binta, "profile", awa.id);
    expect((await send(awa, id)).error).toBeNull();

    await report(others[0]!, "profile", awa.id);
    expect((await send(awa, id)).error?.code).toBe("PL423");
    expect((await start(awa, others[1]!)).error?.code).toBe("PL423");
    expect(await view(awa, id)).toMatchObject({ muted: true });
    expect(await view(ousmane, id)).toMatchObject({ muted: false });

    for (const [type, target] of [["message", message], ["profile", awa.id]] as const) {
      const done = await service.rpc("resolve_reports", {
        p_actor_id: moderator.id,
        p_target_type: type,
        p_target_id: target,
        p_action: "dismissed",
      });
      expect(done.error).toBeNull();
    }
    expect((await send(awa, id)).error).toBeNull();
  });

  it("retire le message signalé pour les deux personnes et avertit son auteur", async () => {
    const id = await conversation();
    await said(awa, id, "Bonjour");
    const insult = await said(awa, id, "Une insulte");
    await report(ousmane, "message", insult);

    const done = await service.rpc("resolve_reports", {
      p_actor_id: moderator.id,
      p_target_type: "message",
      p_target_id: insult,
      p_action: "removed",
    });
    expect(done.data).toBe(1);
    expect(await readable(awa, id)).toEqual(["Bonjour"]);
    expect(await readable(ousmane, id)).toEqual(["Bonjour"]);
    expect(await list(ousmane)).toMatchObject([{ last_content: "Bonjour" }]);
    expect((await news(awa)).map((row) => row.type)).toContain("moderation.warning");
  });
});

describe("clés de chiffrement", () => {
  it("chacun ne lit que les siennes, et rien ne s'écrit depuis le navigateur", async () => {
    for (const table of ["messaging_keys", "messaging_vaults"] as const) {
      const mine = await awa.client.from(table).select("user_id");
      expect(mine.error).toBeNull();
      expect(new Set(mine.data!.map((row) => row.user_id))).toEqual(new Set([awa.id]));
      expectPermissionDenied((await anonClient().from(table).select("*").limit(1)).error);
      expectPermissionDenied((await awa.client.from(table).delete().eq("user_id", awa.id)).error);
    }
    expectPermissionDenied((await awa.client.from("reported_message_keys").select("*").limit(1)).error);
    expectPermissionDenied((await moderator.client.from("reported_message_keys").select("*").limit(1)).error);
    expectPermissionDenied(
      (await awa.client.rpc("confirm_messaging_key", { p_actor_id: awa.id, p_key_id: keyOf.get(awa.id)! })).error,
    );
  });

  it("garde les anciennes clés publiques, n'en remplace une que sur demande, et pas sans fin", async () => {
    const newcomer = await createActor();
    const first = await giveKey(newcomer, false);
    expect(first.error).toBeNull();
    expect((await giveKey(newcomer, false)).error?.code).toBe("PL409");

    const confirm = (keyId: string) =>
      service.rpc("confirm_messaging_key", { p_actor_id: newcomer.id, p_key_id: keyId });
    expect((await confirm(first.keyId)).data).toBe(true);
    const second = await giveKey(newcomer);
    expect((await confirm(first.keyId)).data).toBe(false);
    const [vault] = await sql<{ key_id: string; confirmed_at: string | null }>(
      "select key_id, confirmed_at from public.messaging_vaults where user_id = $1",
      [newcomer.id],
    );
    expect(vault).toEqual({ key_id: second.keyId, confirmed_at: null });

    for (let i = 0; i < 3; i += 1) expect((await giveKey(newcomer)).error).toBeNull();
    expect((await giveKey(newcomer)).error?.code).toBe("PL429");
    const kept = await sql<{ retired: boolean }>(
      "select retired_at is not null as retired from public.messaging_keys where user_id = $1",
      [newcomer.id],
    );
    expect(kept.filter((row) => row.retired)).toHaveLength(4);
    expect(kept.filter((row) => !row.retired)).toHaveLength(1);
  });

  it("donne à chaque participant les clés des deux, et rien à un tiers", async () => {
    const id = await conversation();
    await said(awa, id, "Bonjour");
    const seen = await view(ousmane, id);
    expect(seen).toMatchObject({ my_key: keyOf.get(ousmane.id), other_key: keyOf.get(awa.id) });
    expect(Object.keys(seen!.keys as object)).toEqual(expect.arrayContaining([keyOf.get(awa.id), keyOf.get(ousmane.id)]));
    expect(Object.keys(seen!.keys as object)).not.toContain(keyOf.get(binta.id));
    expect(await list(ousmane)).toMatchObject([
      { last_sealed: { version: 1, senderKey: keyOf.get(awa.id) }, last_peer_key: `${"A".repeat(87)}=` },
    ]);
    expect(await view(binta, id)).toBeNull();
  });
});

describe("compte supprimé", () => {
  it("emporte ses conversations et leurs annonces", async () => {
    const leaving = await createActor();
    await giveKey(leaving);
    const id = await conversation(leaving, ousmane);
    await said(leaving, id);
    await service.rpc("set_block", { p_actor_id: ousmane.id, p_other_id: leaving.id, p_blocked: true });

    const { error } = await service.rpc("delete_account", { p_user_id: leaving.id, p_photos: [] });
    expect(error).toBeNull();
    expect(await sql("select 1 from public.messages where conversation_id = $1", [id])).toEqual([]);
    expect(await sql("select 1 from public.user_blocks where blocker_id = $1", [ousmane.id])).toEqual([]);
    expect(await news(ousmane)).toEqual([]);
    expect(await sql("select 1 from public.messaging_keys where user_id = $1", [leaving.id])).toEqual([]);
    expect(await sql("select 1 from public.messaging_vaults where user_id = $1", [leaving.id])).toEqual([]);
  });

  it("ne se bloque pas quand les deux personnes d'une conversation partent au même moment", async () => {
    for (let round = 0; round < 4; round += 1) {
      const [first, second] = await Promise.all([createActor(), createActor()]);
      await Promise.all([giveKey(first), giveKey(second)]);
      const id = await conversation(first, second);
      await said(first, id);
      await said(second, id);

      const results = await Promise.all(
        [first, second].map((actor) => service.auth.admin.deleteUser(actor.id)),
      );
      expect(results.map((result) => result.error?.message ?? null)).toEqual([null, null]);
      expect(await sql("select 1 from public.conversations where id = $1", [id])).toEqual([]);
    }
  });
});
