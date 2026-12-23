/**
 * Les routes de la messagerie de bout en bout : de vraies sessions et la vraie base. Seul
 * `cookies()` de Next.js est remplacé.
 */
import { randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { POST as blockRoute } from "@/app/api/blocks/route";
import { POST as actRoute, GET as threadRoute } from "@/app/api/conversations/[id]/route";
import { POST as sendRoute } from "@/app/api/conversations/[id]/messages/route";
import { GET as listRoute, POST as startRoute } from "@/app/api/conversations/route";
import { GET as feedRoute } from "@/app/api/notifications/unread/route";
import { POST as reportRoute } from "@/app/api/reports/route";
import { features } from "@/constants/features";
import { messagingLimits } from "@/constants/messaging";
import { OWNER_HEADER } from "@/constants/offline";
import type { ConversationPage, Message, Thread } from "@/lib/messaging/types";
import type { CurrentUser } from "@/lib/auth/current-user";
import { apiRoutes } from "@/lib/security/route-policy";
import type { NotificationFeed } from "@/lib/social/types";
import { listReportQueue } from "@/services/admin/reports";
import { listNotificationsPage } from "@/services/dashboard/notifications";

import { anonClient, cleanup, closePool, createActor, sql, type Actor } from "../db/helpers/db";
import { sessionOf, type Cookie } from "../db/helpers/session";

const request = vi.hoisted(() => ({ cookies: [] as { name: string; value: string }[] }));

vi.mock("next/cache", () => ({ revalidateTag: () => {}, unstable_cache: <T,>(read: T) => read }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => request.cookies, set: () => {} }) }));

const origin = "http://localhost:3000";
const config = inject("supabase");

function environment() {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.apiUrl);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", config.anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", config.serviceRoleKey);
  vi.stubEnv("IP_HASH_SALT", "sel-des-tests-d-integration");
}

type Person = Actor & { cookies: Cookie[] };

async function person(roles: Parameters<typeof createActor>[0] = []): Promise<Person> {
  const actor = await createActor(roles);
  return { ...actor, cookies: await sessionOf(actor) };
}

let awa: Person;
let ousmane: Person;
let binta: Person;
let moderator: Person;

beforeAll(async () => {
  environment();
  [awa, ousmane, binta, moderator] = await Promise.all([person(), person(), person(), person(["moderator"])]);
});

beforeEach(async () => {
  environment();
  // Les compteurs de débit d'un test ne doivent pas peser sur le suivant.
  await sql("delete from public.rate_limits");
});

afterEach(async () => {
  vi.unstubAllEnvs();
  const ids = [awa.id, ousmane.id, binta.id, moderator.id];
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

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
type Failure = { code: string; fields?: string[]; retryAfterSeconds?: number };
type Answer<T> = { status: number; data: T; error?: Failure };

async function call<T>(
  handler: unknown,
  as: Person | null,
  method: string,
  path: string,
  options: { id?: string; body?: object; headers?: Record<string, string> } = {},
): Promise<Answer<T>> {
  request.cookies = as?.cookies ?? [];
  const response = await (handler as Handler)(
    new Request(`${origin}${path}`, {
      method,
      body: options.body ? JSON.stringify(options.body) : undefined,
      headers: {
        origin,
        host: "localhost:3000",
        ...(options.body ? { "content-type": "application/json" } : {}),
        ...options.headers,
      },
    }),
    { params: Promise.resolve<Record<string, string>>(options.id ? { id: options.id } : {}) },
  );
  const body = (await response.json()) as { data: T; error?: Failure };
  return { status: response.status, data: body.data, error: body.error };
}

const start = (as: Person | null, other: Person) =>
  call<{ id: string }>(startRoute, as, "POST", "/api/conversations", { body: { recipient_id: other.id } });

const send = (as: Person | null, id: string, content: string, clientId: string = randomUUID(), headers = {}) =>
  call<Message>(sendRoute, as, "POST", `/api/conversations/${id}/messages`, {
    id,
    body: { client_id: clientId, content },
    headers,
  });

const thread = (as: Person | null, id: string, before?: string) =>
  call<Thread>(threadRoute, as, "GET", `/api/conversations/${id}${before ? `?before=${before}` : ""}`, { id });

const act = (as: Person | null, id: string, action: string) =>
  call<null>(actRoute, as, "POST", `/api/conversations/${id}`, { id, body: { action } });

const list = (as: Person | null, query = "") =>
  call<ConversationPage>(listRoute, as, "GET", `/api/conversations${query}`);

const block = (as: Person, other: Person, blocked = true) =>
  call<null>(blockRoute, as, "POST", "/api/blocks", { body: { user_id: other.id, blocked } });

async function opened(by: Person = awa, other: Person = ousmane): Promise<string> {
  const answer = await start(by, other);
  expect(answer.status).toBe(201);
  return answer.data.id;
}

const userOf = (of: Person, role: CurrentUser["roles"][number]): CurrentUser => ({
  id: of.id,
  email: of.email,
  roles: [role],
  status: "active",
});

describe("un visiteur", () => {
  it("ne peut rien lire ni rien écrire", async () => {
    const id = await opened();
    const answers = [
      await start(null, ousmane),
      await send(null, id, "Anonyme"),
      await thread(null, id),
      await list(null),
      await act(null, id, "read"),
    ];
    expect(answers.map((answer) => answer.status)).toEqual([401, 401, 401, 401, 401]);
  });
});

describe("une conversation", () => {
  it("se tient entre deux personnes, et personne d'autre n'y entre", async () => {
    const id = await opened();
    const sent = await send(awa, id, "  Bonjour <b>Ousmane</b>  ");
    expect(sent.status).toBe(201);
    // Le texte est gardé tel qu'écrit, sans devenir du HTML, débarrassé de ses blancs inutiles.
    expect(sent.data).toMatchObject({ mine: true, content: "Bonjour <b>Ousmane</b>" });

    const received = await thread(ousmane, id);
    expect(received.data.conversation).toMatchObject({ id, other: { id: awa.id, name: "Awa Diatta", active: true } });
    expect(received.data.page.messages).toEqual([expect.objectContaining({ id: sent.data.id, mine: false })]);

    for (const answer of [await thread(binta, id), await send(binta, id, "Intrus"), await act(binta, id, "delete")]) {
      expect(answer.status).toBe(404);
    }
    // La même réponse que pour une conversation qui n'existe pas.
    expect((await thread(binta, randomUUID())).status).toBe(404);
    expect((await list(binta)).data.items).toEqual([]);
  });

  it("refuse un texte vide, trop long, ou un champ en trop", async () => {
    const id = await opened();
    for (const content of ["   ", "a".repeat(messagingLimits.messageMax + 1)]) {
      const answer = await send(awa, id, content);
      expect(answer.status).toBe(400);
      expect(answer.error?.fields).toContain("body.content");
    }
    const forged = await call(sendRoute, awa, "POST", `/api/conversations/${id}/messages`, {
      id,
      body: { client_id: randomUUID(), content: "x", author_id: ousmane.id },
    });
    expect(forged.status).toBe(400);
  });

  it("n'enregistre qu'une fois un message renvoyé", async () => {
    const id = await opened();
    const clientId = randomUUID();
    const first = await send(awa, id, "Une seule fois", clientId);
    const again = await send(awa, id, "Une seule fois", clientId);
    expect(again.status).toBe(201);
    expect(again.data).toEqual(first.data);
    expect((await thread(ousmane, id)).data.page.messages).toHaveLength(1);
  });

  it("refuse un envoi resté en file sous un autre compte", async () => {
    const id = await opened();
    const answer = await send(awa, id, "Parti sous un autre compte", randomUUID(), { [OWNER_HEADER]: binta.id });
    expect(answer.status).toBe(409);
    expect(answer.error?.code).toBe("ACCOUNT_MISMATCH");
  });

  it("se feuillette en remontant, sans doublon ni oubli, même à date égale", async () => {
    const id = await opened();
    // Soixante-cinq messages, deux par instant.
    await sql(
      `insert into public.messages (conversation_id, author_id, client_id, content, created_at)
       select $1, $2, gen_random_uuid(), 'n° ' || n, timestamptz '2026-12-01 00:00:00+00' + make_interval(mins => n / 2)
         from generate_series(1, 65) as n`,
      [id, awa.id],
    );

    const seen: string[] = [];
    const sizes: number[] = [];
    let before: string | undefined;
    do {
      const answer = await thread(ousmane, id, before);
      expect(answer.status).toBe(200);
      sizes.push(answer.data.page.messages.length);
      seen.unshift(...answer.data.page.messages.map((message) => message.content));
      before = answer.data.page.olderCursor ?? undefined;
    } while (before);

    expect(sizes).toEqual([30, 30, 5]);
    expect(new Set(seen).size).toBe(65);
    const times = seen.map((content) => Math.floor(Number(content.slice(3)) / 2));
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect((await thread(ousmane, id, "n-importe-quoi")).status).toBe(400);
  });

  it("compte les non-lus, puis les marque lus", async () => {
    const id = await opened();
    await send(awa, id, "Un");
    await send(awa, id, "Deux");
    expect((await list(ousmane)).data.items).toEqual([
      expect.objectContaining({ id, unread: 2, lastMessage: { content: "Deux", mine: false } }),
    ]);
    expect((await list(awa)).data.items[0]).toMatchObject({ unread: 0, lastMessage: { content: "Deux", mine: true } });

    expect((await act(ousmane, id, "read")).status).toBe(200);
    expect((await list(ousmane)).data.items[0]).toMatchObject({ unread: 0 });
  });

  it("s'archive et se supprime de son côté", async () => {
    const id = await opened();
    await send(awa, id, "Bonjour");
    await act(ousmane, id, "archive");
    expect((await list(ousmane)).data.items).toEqual([]);
    expect((await list(ousmane, "?archived=1")).data.items).toHaveLength(1);
    await act(ousmane, id, "delete");
    expect((await list(ousmane, "?archived=1")).data.items).toEqual([]);
    expect((await thread(ousmane, id)).data.page.messages).toEqual([]);
    expect((await thread(awa, id)).data.page.messages).toHaveLength(1);
  });
});

describe("cloche et nouvelles", () => {
  it("annonce un message reçu et mène à la conversation", async () => {
    const id = await opened();
    await send(awa, id, "Tu as des plants ?");
    const bell = await call<NotificationFeed>(feedRoute, ousmane, "GET", "/api/notifications/unread");
    expect(bell.data.unread).toBe(1);

    request.cookies = ousmane.cookies;
    const page = await listNotificationsPage(ousmane.id);
    expect(page.items).toEqual([expect.objectContaining({ kind: "message", conversationId: id, plantationId: null })]);

    await act(ousmane, id, "read");
    expect((await call<NotificationFeed>(feedRoute, ousmane, "GET", "/api/notifications/unread")).data.unread).toBe(0);
  });
});

describe("abus", () => {
  it("limite les messages par minute et dit quand réessayer", async () => {
    const id = await opened();
    for (let i = 0; i < messagingLimits.perMinute; i += 1) expect((await send(awa, id, `Message ${i}`)).status).toBe(201);
    const refused = await send(awa, id, "Un de trop");
    expect(refused.status).toBe(429);
    expect(refused.error).toMatchObject({ code: "RATE_LIMITED", retryAfterSeconds: 60 });
  });

  it("refuse le même texte envoyé en série", async () => {
    const id = await opened();
    const text = "Achetez mes plants les moins chers du pays";
    for (let i = 0; i < 3; i += 1) expect((await send(awa, id, text)).status).toBe(201);
    const refused = await send(awa, id, text);
    expect(refused.status).toBe(400);
    expect(refused.error?.fields).toEqual(["body.content.repeated"]);
  });

  it("dit qu'un blocage empêche d'écrire, et le lève", async () => {
    const id = await opened();
    await send(awa, id, "Bonjour");
    expect((await block(ousmane, awa)).status).toBe(200);
    const refused = await send(awa, id, "Tu es là ?");
    expect(refused.status).toBe(403);
    expect(refused.error?.fields).toEqual(["messaging.blocked"]);
    expect((await start(awa, ousmane)).status).toBe(403);
    expect((await thread(ousmane, id)).data.conversation.blockedByMe).toBe(true);

    await block(ousmane, awa, false);
    expect((await send(awa, id, "Tu es là ?")).status).toBe(201);
  });

  it("refuse l'accès à un compte suspendu, et de lui écrire", async () => {
    const id = await opened();
    await sql("update public.profiles set status = 'suspended' where id = $1", [awa.id]);
    expect((await send(awa, id, "Suspendu")).status).toBe(403);
    expect((await send(ousmane, id, "Tu es là ?")).status).toBe(404);
    expect((await start(binta, awa)).status).toBe(404);
  });

  it("montre à la modération le seul message signalé, et le note au journal", async () => {
    const id = await opened();
    await send(awa, id, "Secret entre nous");
    const insult = await send(awa, id, "Message signalé");
    const report = await call(reportRoute, ousmane, "POST", "/api/reports", {
      body: { target_type: "message", target_id: insult.data.id, reason: "insult" },
    });
    expect(report.status).toBe(201);

    request.cookies = moderator.cookies;
    const queue = await listReportQueue(userOf(moderator, "moderator"), "fr");
    const found = queue.items.find((group) => group.targetId === insult.data.id);
    expect(found?.content).toEqual({
      type: "message",
      text: "Message signalé",
      author: { id: awa.id, name: "Awa Diatta" },
      visible: true,
    });
    expect(JSON.stringify(queue)).not.toContain("Secret entre nous");

    const journal = await sql<{ actor_id: string }>(
      "select actor_id from public.audit_logs where action = 'report.message_viewed' and entity_id = $1",
      [insult.data.id],
    );
    expect(journal).toEqual([{ actor_id: moderator.id }]);
  });
});

describe("le temps réel", () => {
  const channelOf = async (of: Person) =>
    (await call<NotificationFeed>(feedRoute, of, "GET", "/api/notifications/unread")).data.channel;

  /** Écoute un canal comme le fait la cloche, et attend que le serveur relaie vraiment. */
  async function listen(topic: string) {
    const listener = anonClient();
    const received: unknown[] = [];
    const channel = listener.channel(topic);
    await new Promise<void>((resolve, reject) => {
      channel
        .on("broadcast", { event: "message" }, (message) => received.push(message.payload))
        .subscribe((status, error) => {
          if (status === "SUBSCRIBED") resolve();
          else if (status !== "CLOSED") reject(error ?? new Error(status));
        });
    });
    await vi.waitFor(
      async () => {
        await sql("select realtime.send('{}'::jsonb, 'message', $1, false)", [topic]);
        expect(received.length).toBeGreaterThan(0);
      },
      { timeout: 20_000, interval: 500 },
    );
    return { received, stop: () => listener.removeChannel(channel) };
  }

  it("ne prévient que les deux personnes, sans rien dire ; l'abonnement d'un tiers reste sans effet", async () => {
    const id = await opened();
    // L'un après l'autre : les deux appels se partagent les cookies simulés.
    const recipient = await channelOf(ousmane);
    const third = await channelOf(binta);
    expect(third).not.toBe(recipient);
    // Le nom du canal d'autrui ne se lit pas, et aucune table de la messagerie n'est diffusée.
    expect((await binta.client.from("notification_channels").select("*")).data ?? []).toEqual([]);
    expect(
      await sql(
        "select 1 from pg_publication_tables where schemaname = 'public' and tablename in ('messages', 'conversations', 'conversation_participants')",
      ),
    ).toEqual([]);

    const theirs = await listen(recipient);
    const spy = await listen(third);
    // Le tiers tente aussi de suivre la table des messages avec sa propre session.
    const overheard: unknown[] = [];
    const table = binta.client
      .channel(`espion-${randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, (change) => overheard.push(change));
    await new Promise<void>((resolve) => void table.subscribe((status) => status !== "CLOSED" && resolve()));
    try {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      theirs.received.length = 0;
      spy.received.length = 0;

      expect((await send(awa, id, "En secret")).status).toBe(201);
      await vi.waitFor(() => expect(theirs.received).toHaveLength(1), { timeout: 10_000 });
      await new Promise((resolve) => setTimeout(resolve, 1500));
      expect(JSON.stringify(theirs.received)).not.toContain("En secret");
      expect(spy.received).toEqual([]);
      expect(overheard).toEqual([]);
    } finally {
      await Promise.all([theirs.stop(), spy.stop(), binta.client.removeChannel(table)]);
    }
  });
});

describe("fonctionnalité coupée", () => {
  it("les routes répondent comme si elles n'existaient pas", async () => {
    const id = await opened();
    const flags = features as { messaging: boolean };
    flags.messaging = false;
    try {
      for (const answer of [await list(awa), await start(awa, ousmane), await thread(awa, id), await send(awa, id, "x")]) {
        expect(answer.status).toBe(404);
      }
    } finally {
      flags.messaging = true;
    }
  });
});

describe("limites d'appel", () => {
  it("toutes les routes de la messagerie sont réservées aux personnes connectées", () => {
    const routes = Object.entries(apiRoutes).filter(([route]) => /\/api\/(conversations|blocks)/.test(route));
    expect(routes).toHaveLength(6);
    for (const [, policy] of routes) expect(policy.auth).toBe("user");
  });
});
