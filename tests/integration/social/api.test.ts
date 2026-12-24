/**
 * Les routes du réseau social de bout en bout : de vraies sessions et la vraie base. Seuls
 * `cookies()` de Next.js et Cloudflare sont remplacés.
 */
import { randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { DELETE as deleteRoute } from "@/app/api/comments/[id]/route";
import { GET as commentsRoute, POST as commentRoute } from "@/app/api/comments/route";
import { GET as feedRoute } from "@/app/api/notifications/unread/route";
import { GET as ownReactionsRoute, POST as reactionRoute } from "@/app/api/reactions/route";
import { POST as reportRoute } from "@/app/api/reports/route";
import { features } from "@/constants/features";
import { socialLimits } from "@/constants/social";
import { apiRoutes } from "@/lib/security/route-policy";
import type { CommentPage, NotificationFeed, ReactionState } from "@/lib/social/types";
import { listNotificationsPage, markAllNotificationsRead } from "@/services/dashboard/notifications";

import { anonClient, cleanup, closePool, createActor, insertPlantation, sql, type Actor } from "../db/helpers/db";
import { sessionOf, type Cookie } from "../db/helpers/session";

const request = vi.hoisted(() => ({ cookies: [] as { name: string; value: string }[] }));
const turnstile = vi.hoisted(() => ({ verdict: "valid" as "valid" | "invalid" | "unavailable", calls: 0 }));

vi.mock("next/cache", () => ({ revalidateTag: () => {}, unstable_cache: <T,>(read: T) => read }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => request.cookies, set: () => {} }) }));
vi.mock("@/lib/security/turnstile", () => ({
  verifyTurnstile: async () => {
    turnstile.calls += 1;
    return turnstile.verdict;
  },
}));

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

async function person(): Promise<Person> {
  const actor = await createActor();
  return { ...actor, cookies: await sessionOf(actor) };
}

let planter: Person;
let awa: Person;
let ousmane: Person;
let tree: string;

beforeAll(async () => {
  environment();
  [planter, awa, ousmane] = await Promise.all([person(), person(), person()]);
});

beforeEach(async () => {
  environment();
  turnstile.verdict = "valid";
  turnstile.calls = 0;
  // Les compteurs de débit d'un test ne doivent pas peser sur le suivant.
  await sql("delete from public.rate_limits");
  tree = await insertPlantation(planter.id, { status: "approved", photo: true });
});

afterEach(async () => {
  vi.unstubAllEnvs();
  const ids = [planter.id, awa.id, ousmane.id];
  await sql("delete from public.plantations where user_id = any($1::uuid[])", [ids]);
  await sql("delete from public.reports where reporter_id = any($1::uuid[])", [ids]);
  await sql("delete from public.notifications where user_id = any($1::uuid[])", [ids]);
  await sql("update public.profiles set status = 'active' where id = any($1::uuid[])", [ids]);
});

afterAll(async () => {
  await cleanup();
  await closePool();
});

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
type Answer<T> = { status: number; data: T; error?: { code: string; fields?: string[] }; cache: string | null };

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
  const body = (await response.json()) as { data: T; error?: { code: string; fields?: string[] } };
  return { status: response.status, data: body.data, error: body.error, cache: response.headers.get("cache-control") };
}

const publish = (as: Person | null, content: string, extra: object = {}) =>
  call<{ id: string }>(commentRoute, as, "POST", "/api/comments", { body: { plantation_id: tree, content, ...extra } });

const list = (cursor?: string) =>
  call<CommentPage>(commentsRoute, null, "GET", `/api/comments?plantation=${tree}${cursor ? `&cursor=${cursor}` : ""}`);

const remove = (as: Person | null, id: string) =>
  call<null>(deleteRoute, as, "DELETE", `/api/comments/${id}`, { id });

const toggle = (as: Person | null, type = "bravo") =>
  call<ReactionState>(reactionRoute, as, "POST", "/api/reactions", { body: { plantation_id: tree, type } });

describe("un visiteur", () => {
  it("lit les commentaires, sans être connecté", async () => {
    await publish(awa, "Belle pousse");
    const answer = await list();
    expect(answer.status).toBe(200);
    expect(answer.data.items).toEqual([
      expect.objectContaining({ content: "Belle pousse", author: { id: awa.id, name: "Awa Diatta", avatar: null } }),
    ]);
    expect(answer.cache).toBe("no-store");
  });

  it("ne peut ni écrire, ni réagir, ni signaler, ni lire une cloche", async () => {
    const answers = [
      await publish(null, "Anonyme"),
      await toggle(null),
      await remove(null, randomUUID()),
      await call(reportRoute, null, "POST", "/api/reports", {
        body: { target_type: "plantation", target_id: tree, reason: "spam" },
      }),
      await call(ownReactionsRoute, null, "GET", `/api/reactions?plantation=${tree}`),
      await call(feedRoute, null, "GET", "/api/notifications/unread"),
    ];
    expect(answers.map((answer) => [answer.status, answer.error?.code])).toEqual(
      answers.map(() => [401, "UNAUTHENTICATED"]),
    );
  });
});

describe("commentaires", () => {
  it("publie, pagine, puis retire le sien et pas celui d'un autre", async () => {
    const mine = await publish(awa, "  Belle <b>pousse</b>  ");
    expect(mine.status).toBe(201);
    for (let index = 0; index < socialLimits.commentsPageSize; index++) {
      // Au-delà de quelques envois rapprochés, l'anti-robot accompagne le texte.
      expect((await publish(ousmane, `Mot ${index}`, { captcha_token: "jeton" })).status).toBe(201);
    }

    const first = await list();
    expect(first.data.items).toHaveLength(socialLimits.commentsPageSize);
    const second = await list(first.data.nextCursor!);
    // Le texte est gardé tel qu'écrit : c'est l'affichage qui l'échappe.
    expect(second.data.items.map((item) => item.content)).toEqual(["Belle <b>pousse</b>"]);
    expect(second.data.nextCursor).toBeNull();

    expect((await remove(ousmane, mine.data.id)).status).toBe(404);
    expect((await remove(awa, mine.data.id)).status).toBe(200);
    expect((await list(first.data.nextCursor!)).data.items).toEqual([]);
    expect(
      await sql("select action from public.audit_logs where actor_id = $1 and action = 'comment.delete'", [awa.id]),
    ).toHaveLength(1);
  });

  it("refuse le vide, le trop long, un curseur inventé et un arbre non publié", async () => {
    expect((await publish(awa, "   ")).error?.fields).toEqual(["body.content"]);
    expect((await publish(awa, "a".repeat(501))).status).toBe(400);
    expect((await list("pas-un-curseur")).status).toBe(400);
    tree = await insertPlantation(planter.id, { status: "pending" });
    expect((await publish(awa, "Trop tôt")).status).toBe(404);
  });

  it("dit que c'est un mot refusé, un doublon ou un compte suspendu", async () => {
    expect((await publish(awa, "Quel connard")).error).toMatchObject({
      code: "VALIDATION_FAILED",
      fields: ["body.content.banned"],
    });
    await publish(awa, "Magnifique");
    expect((await publish(awa, "magnifique")).status).toBe(409);

    await sql("update public.profiles set status = 'suspended' where id = $1", [awa.id]);
    expect((await publish(awa, "Encore")).error?.code).toBe("ACCOUNT_SUSPENDED");
  });

  it("demande l'anti-robot pour un lien ou pour beaucoup d'envois rapprochés", async () => {
    const link = "Voir https://exemple.test";
    expect((await publish(awa, link)).error?.code).toBe("CAPTCHA_REQUIRED");
    turnstile.verdict = "invalid";
    expect((await publish(awa, link, { captcha_token: "faux" })).error?.code).toBe("CAPTCHA_REQUIRED");
    turnstile.verdict = "unavailable";
    expect((await publish(awa, link, { captcha_token: "jeton" })).status).toBe(503);
    turnstile.verdict = "valid";
    expect((await publish(awa, link, { captcha_token: "jeton" })).status).toBe(201);

    for (let index = 0; index < socialLimits.suspiciousComments; index++) await publish(ousmane, `Message ${index}`);
    turnstile.calls = 0;
    expect((await publish(ousmane, "Un de plus")).error?.code).toBe("CAPTCHA_REQUIRED");
    expect((await publish(ousmane, "Un de plus", { captcha_token: "jeton" })).status).toBe(201);
    expect(turnstile.calls).toBe(1);
  });

  it("limite le débit par personne", async () => {
    const { max } = apiRoutes["POST /api/comments"].rateLimit;
    const attempts = Array.from({ length: max }, () => publish(awa, ""));
    expect((await Promise.all(attempts)).every((answer) => answer.status === 400)).toBe(true);
    expect((await publish(awa, "Un de trop")).error?.code).toBe("RATE_LIMITED");
  });

  it("limite le débit par adresse, pour des comptes différents", async () => {
    vi.stubEnv("VERCEL", "1");
    const headers = { "x-vercel-forwarded-for": "10.20.30.40" };
    const send = (as: Person) =>
      call(commentRoute, as, "POST", "/api/comments", { body: { plantation_id: tree, content: "" }, headers });
    const { max } = apiRoutes["POST /api/comments"].rateLimit;
    await Promise.all(Array.from({ length: max }, (_, index) => send(index % 2 === 0 ? awa : ousmane)));
    expect((await send(planter)).status).toBe(429);
  });
});

describe("réactions", () => {
  it("bascule, rend les compteurs et la liste des siennes", async () => {
    expect((await toggle(awa)).data).toEqual({
      active: true,
      counts: { comments: 0, encouragement: 0, bravo: 1, seedling: 0, heart: 0 },
    });
    await toggle(awa, "heart");
    const mine = await call<string[]>(ownReactionsRoute, awa, "GET", `/api/reactions?plantation=${tree}`);
    expect(mine.data.sort()).toEqual(["bravo", "heart"]);
    expect((await toggle(awa)).data).toMatchObject({ active: false, counts: { bravo: 0, heart: 1 } });
    expect((await toggle(awa, "pouce")).status).toBe(400);
  });
});

describe("signalements", () => {
  it("enregistre une fois, et refuse ce qui ne peut pas être signalé", async () => {
    const report = (body: object) => call<null>(reportRoute, awa, "POST", "/api/reports", { body });
    const body = { target_type: "plantation", target_id: tree, reason: "fake" };
    expect((await report(body)).status).toBe(201);
    expect((await report(body)).status).toBe(201);
    expect(await sql("select 1 from public.reports where target_id = $1", [tree])).toHaveLength(1);
    expect((await report({ ...body, target_type: "donation" })).status).toBe(400);
    // Un produit se signale désormais : sans produit à cette adresse, il est introuvable.
    expect((await report({ ...body, target_type: "product" })).status).toBe(404);
    expect((await report({ ...body, reason: "autre chose" })).status).toBe(400);
  });
});

describe("la cloche", () => {
  it("compte les non lues et donne un canal secret, toujours le même", async () => {
    const before = await call<NotificationFeed>(feedRoute, planter, "GET", "/api/notifications/unread");
    expect(before.data.unread).toBe(0);
    expect(before.data.channel).toMatch(/^notifications:[0-9a-f-]{36}$/);
    expect(before.data.channel).not.toContain(planter.id);

    await publish(awa, "Bravo");
    await toggle(ousmane);
    const after = await call<NotificationFeed>(feedRoute, planter, "GET", "/api/notifications/unread");
    expect(after.data).toEqual({ unread: 2, channel: before.data.channel });
    expect((await call<NotificationFeed>(feedRoute, awa, "GET", "/api/notifications/unread")).data.channel).not.toBe(
      before.data.channel,
    );
  });
});

describe("la page des nouvelles", () => {
  it("les sert page par page, avec le lien vers la fiche publique", async () => {
    const extra = socialLimits.notificationsPageSize + 2;
    for (let index = 0; index < extra; index++) {
      await sql(
        "insert into public.notifications (user_id, type, payload, created_at) values ($1, 'comment.received', $2, now() - make_interval(mins => $3))",
        [planter.id, { plantation_id: tree }, index],
      );
    }
    await sql("insert into public.notifications (user_id, type) values ($1, 'order.received')", [planter.id]);
    request.cookies = planter.cookies;

    const first = await listNotificationsPage(planter.id);
    expect(first.items).toHaveLength(socialLimits.notificationsPageSize);
    expect(first.items[0]).toMatchObject({ kind: "comment", plantationId: tree, public: true, read: false });
    expect(first.unread).toBe(extra);
    const second = await listNotificationsPage(planter.id, first.nextCursor!);
    expect(second.items).toHaveLength(2);
    expect(second.nextCursor).toBeNull();
    expect(new Set([...first.items, ...second.items].map((item) => item.id)).size).toBe(extra);
    expect((await listNotificationsPage(planter.id, "illisible")).items[0]!.id).toBe(first.items[0]!.id);

    await markAllNotificationsRead(planter.id);
    expect((await listNotificationsPage(planter.id)).unread).toBe(0);
  });
});

describe("le temps réel", () => {
  it("annonce la nouvelle sur le canal secret, sans rien en dire", async () => {
    const feed = await call<NotificationFeed>(feedRoute, planter, "GET", "/api/notifications/unread");
    const listener = anonClient();
    const received: unknown[] = [];
    const channel = listener.channel(feed.data.channel);
    await new Promise<void>((resolve, reject) => {
      channel
        .on("broadcast", { event: "notification" }, (message) => received.push(message.payload))
        .subscribe((status, error) => {
          if (status === "SUBSCRIBED") resolve();
          else if (status !== "CLOSED") reject(error ?? new Error(status));
        });
    });
    try {
      // En local, le serveur Realtime ne relaie la base que quelques secondes après la première
      // connexion : on attend qu'un essai arrive avant de mesurer.
      await vi.waitFor(
        async () => {
          await sql("select realtime.send('{}'::jsonb, 'notification', $1, false)", [feed.data.channel]);
          expect(received.length).toBeGreaterThan(0);
        },
        { timeout: 20_000, interval: 500 },
      );
      await new Promise((resolve) => setTimeout(resolve, 1500));
      received.length = 0;

      await publish(awa, "En direct");
      await vi.waitFor(() => expect(received).toHaveLength(1), { timeout: 10_000 });
      expect(JSON.stringify(received[0])).not.toContain("En direct");
    } finally {
      await listener.removeChannel(channel);
    }
  });
});

describe("fonctionnalité coupée", () => {
  it("répond comme si les routes n'existaient pas", async () => {
    const flags = features as { social: boolean };
    flags.social = false;
    try {
      expect([(await list()).status, (await publish(awa, "Rien")).status, (await toggle(awa)).status]).toEqual([
        404, 404, 404,
      ]);
    } finally {
      flags.social = true;
    }
  });
});
