// @vitest-environment node
// L'envoi de la file : l'attente entre deux essais, ce que devient un arbre après chaque réponse,
// l'ordre d'envoi et l'absence de doublon.
import "fake-indexeddb/auto";

import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MAX_SEND_ATTEMPTS, OWNER_HEADER, RETRY_BASE_MS, RETRY_MAX_MS } from "@/constants/offline";
import { createOutbox, type OutboxItem } from "@/lib/offline/outbox";
import { ownerFetch } from "@/lib/offline/owner-fetch";
import type { PlantationSubmission, SubmitResult } from "@/lib/offline/submitter";
import {
  afterSend,
  backoffDelay,
  createOutboxSender,
  readSessionAccount,
  runSync,
  syncOutbox,
} from "@/lib/offline/sync";

const draft = (clientId: string): PlantationSubmission => ({
  clientId,
  photo: new Blob(["pixels"], { type: "image/webp" }),
  data: { country_code: "SN", latitude: 1, longitude: 2, location_source: "manual", planted_on: "2026-12-15" },
});

const sent: SubmitResult = { status: "sent", id: "serveur" };
const failed = (reason: Extract<SubmitResult, { status: "failed" }>["reason"]): SubmitResult => ({
  status: "failed",
  reason,
  fields: [],
});

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function outboxWith(...ids: string[]) {
  const outbox = createOutbox();
  for (const [index, id] of ids.entries()) await outbox.add("awa", draft(id), index + 1);
  return outbox;
}

const connected = async () => ({ id: "awa" });
const noJitter = () => 0.5;

describe("attente entre deux essais", () => {
  it("double à chaque échec et reste plafonnée", () => {
    expect([1, 2, 3].map((attempts) => backoffDelay(attempts, () => 1))).toEqual([
      RETRY_BASE_MS,
      RETRY_BASE_MS * 2,
      RETRY_BASE_MS * 4,
    ]);
    expect(backoffDelay(50, () => 1)).toBe(RETRY_MAX_MS);
  });

  it("porte une part de hasard, jamais moins de la moitié", () => {
    expect(backoffDelay(1, () => 0)).toBe(RETRY_BASE_MS / 2);
    expect(backoffDelay(0, () => 1)).toBe(RETRY_BASE_MS);
    const drawn = backoffDelay(1);
    expect(drawn).toBeGreaterThanOrEqual(RETRY_BASE_MS / 2);
    expect(drawn).toBeLessThanOrEqual(RETRY_BASE_MS);
  });
});

describe("ce que devient un arbre après un essai", () => {
  const item = { clientId: "a", attempts: 0, status: "sending" } as OutboxItem;

  it.each([sent, { status: "queued" } as const])("reçu (%j) : il sort de la file", (result) => {
    expect(afterSend(item, result, 0)).toEqual({ item: null, halt: false });
  });

  it("session fermée : il attend une reconnexion et arrête l'envoi", () => {
    expect(afterSend(item, failed("unauthenticated"), 5)).toMatchObject({
      item: { status: "needsLogin", updatedAt: 5 },
      halt: true,
    });
  });

  it("compte suspendu : à corriger, et les suivants ne partent pas", () => {
    expect(afterSend(item, failed("suspended"), 0)).toMatchObject({ item: { status: "rejected" }, halt: true });
  });

  it.each(["invalid", "photo", "locked"] as const)("refus définitif (%s) : à corriger, les suivants partent", (reason) => {
    expect(afterSend(item, failed(reason), 0)).toMatchObject({ item: { status: "rejected", reason }, halt: false });
  });

  it.each(["network", "unavailable", "rateLimited"] as const)("échec passager (%s) : il attend son prochain essai", (reason) => {
    expect(afterSend(item, failed(reason), 100, noJitter)).toMatchObject({
      item: { status: "pending", attempts: 1, nextAttemptAt: 100 + RETRY_BASE_MS * 0.75 },
      halt: true,
    });
  });

  it("après trop d'essais, il est abandonné jusqu'à « Réessayer »", () => {
    const tired = { ...item, attempts: MAX_SEND_ATTEMPTS - 1 };

    expect(afterSend(tired, failed("network"), 0)).toMatchObject({
      item: { status: "abandoned", attempts: MAX_SEND_ATTEMPTS },
      halt: true,
    });
  });
});

describe("envoi de la file", () => {
  it("envoie les arbres un par un, dans l'ordre de déclaration, et vide la file", async () => {
    const outbox = await outboxWith("z", "a");
    const order: string[] = [];
    const send = async (item: OutboxItem) => {
      order.push(item.clientId);
      expect((await outbox.get(item.clientId))?.status).toBe("sending");
      return sent;
    };

    expect(await runSync({ outbox, account: connected, send })).toEqual({ sent: 2, retryAt: null });

    expect(order).toEqual(["z", "a"]);
    expect(await outbox.all()).toEqual([]);
  });

  it("une coupure arrête tout : le suivant ne passe pas devant", async () => {
    const outbox = await outboxWith("a", "b");
    const send = vi.fn(async () => failed("network"));

    const report = await runSync({ outbox, account: connected, send, now: () => 1000, random: noJitter });

    expect(send).toHaveBeenCalledOnce();
    expect(report).toEqual({ sent: 0, retryAt: 1000 + RETRY_BASE_MS * 0.75 });
    expect((await outbox.all()).map((item) => item.status)).toEqual(["pending", "pending"]);

    // Avant l'heure, rien ne part, même l'arbre qui n'a jamais été essayé.
    expect(await runSync({ outbox, account: connected, send, now: () => 1001 })).toEqual({
      sent: 0,
      retryAt: report.retryAt,
    });
    expect(send).toHaveBeenCalledOnce();
  });

  it("un refus définitif n'empêche pas les suivants de partir", async () => {
    const outbox = await outboxWith("a", "b");
    const send = async (item: OutboxItem) => (item.clientId === "a" ? failed("invalid") : sent);

    expect(await runSync({ outbox, account: connected, send })).toEqual({ sent: 1, retryAt: null });

    expect((await outbox.all()).map((item) => [item.clientId, item.status])).toEqual([["a", "rejected"]]);
    // Un arbre à corriger n'est plus réessayé.
    const again = vi.fn(async () => sent);
    await runSync({ outbox, account: connected, send: again });
    expect(again).not.toHaveBeenCalled();
  });

  it("réponse perdue puis nouvel essai : le même identifiant, donc un seul arbre sur le serveur", async () => {
    const outbox = await outboxWith("a");
    const server = new Set<string>();
    let cut = true;
    const send = async (item: OutboxItem) => {
      server.add(item.clientId);
      if (!cut) return sent;
      cut = false;
      return failed("network");
    };
    let now = 10;

    await runSync({ outbox, account: connected, send, now: () => now });
    now += RETRY_MAX_MS;
    expect(await runSync({ outbox, account: connected, send, now: () => now })).toEqual({ sent: 1, retryAt: null });

    expect(server.size).toBe(1);
    expect(await outbox.all()).toEqual([]);
  });

  it("reprend un envoi interrompu par la fermeture de la page", async () => {
    const outbox = await outboxWith("a");
    const [item] = await outbox.all();
    await outbox.put({ ...item!, status: "sending" });

    expect(await runSync({ outbox, account: connected, send: async () => sent })).toMatchObject({ sent: 1 });
  });

  it("session expirée : la file est gardée, puis part après la reconnexion", async () => {
    const outbox = await outboxWith("a", "b");
    const send = vi.fn(async () => sent);

    expect(await runSync({ outbox, account: async () => null, send })).toEqual({ sent: 0, retryAt: null });
    expect(send).not.toHaveBeenCalled();
    expect((await outbox.all()).map((item) => item.status)).toEqual(["needsLogin", "needsLogin"]);

    expect(await runSync({ outbox, account: connected, send })).toMatchObject({ sent: 2 });
  });

  it("n'envoie jamais l'arbre d'un compte sous un autre", async () => {
    const outbox = await outboxWith("a");
    const send = vi.fn(async () => sent);

    expect(await runSync({ outbox, account: async () => ({ id: "moussa" }), send })).toMatchObject({ sent: 0 });

    expect(send).not.toHaveBeenCalled();
    expect(await outbox.all()).toHaveLength(1);
  });

  it("quand la session ne peut pas être lue, revient plus tard sans rien changer", async () => {
    const outbox = await outboxWith("a");
    const account = () => Promise.reject(new Error("réseau"));

    const report = await runSync({ outbox, account, send: async () => sent, now: () => 100, random: noJitter });

    expect(report).toEqual({ sent: 0, retryAt: 100 + RETRY_BASE_MS * 0.75 });
    expect((await outbox.all())[0]).toMatchObject({ status: "pending", attempts: 0 });
  });

  it("une file vide ne demande rien au serveur", async () => {
    const account = vi.fn(connected);

    expect(await runSync({ outbox: createOutbox(), account, send: async () => sent })).toEqual({
      sent: 0,
      retryAt: null,
    });
    expect(account).not.toHaveBeenCalled();
  });

  it("un arbre supprimé pendant son envoi ne réapparaît pas", async () => {
    const outbox = await outboxWith("a");
    const send = async (item: OutboxItem) => {
      await outbox.remove(item.clientId);
      return failed("network");
    };

    await runSync({ outbox, account: connected, send });

    expect(await outbox.all()).toEqual([]);
  });
});

describe("requêtes de l'envoi", () => {
  it("disent à quel compte appartient l'arbre, sans perdre les autres en-têtes", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(null));

    await ownerFetch("awa", fetcher)("/api/plantations", { method: "POST", headers: { Accept: "application/json" } });

    const [, init] = fetcher.mock.calls[0]!;
    expect(new Headers(init?.headers).get(OWNER_HEADER)).toBe("awa");
    expect(new Headers(init?.headers).get("accept")).toBe("application/json");
    expect(init?.method).toBe("POST");
  });

  it("sans fetch fourni, passent par celui du navigateur", async () => {
    const fetcher = vi.fn(async () => new Response(null));
    vi.stubGlobal("fetch", fetcher);

    await ownerFetch("awa")("/api/plantations");

    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("envoient la photo gardée et son identifiant d'envoi", async () => {
    const outbox = await outboxWith("a");
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ data: { id: "serveur" } }, { status: 201 }));

    expect(await createOutboxSender(fetcher)((await outbox.all())[0]!)).toEqual(sent);

    const form = fetcher.mock.calls[0]![1]?.body as FormData;
    expect(JSON.parse(form.get("data") as string)).toMatchObject({ client_id: "a", country_code: "SN" });
    expect((form.get("photo") as File).size).toBe("pixels".length);
  });

  it("lisent le compte de la session", async () => {
    const answer = (body: unknown, status = 200) => async () => Response.json(body, { status });

    expect(await readSessionAccount(answer({ data: { id: "awa", firstName: "Awa" } }))).toEqual({ id: "awa" });
    expect(await readSessionAccount(answer({ data: null }))).toBeNull();
    await expect(readSessionAccount(answer({}, 503))).rejects.toThrow("503");
    // Portail Wi-Fi : il répond 200 à tout.
    await expect(readSessionAccount(answer({ page: "connexion au Wi-Fi" }))).rejects.toThrow("étrangère");
  });

  it("lisent la session avec le fetch du navigateur quand aucun n'est fourni", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ data: null }));

    expect(await readSessionAccount()).toBeNull();
  });
});

describe("envoi de la file de l'appareil", () => {
  const server = () =>
    vi.fn(async (input: RequestInfo | URL) =>
      String(input) === "/api/auth/session"
        ? Response.json({ data: { id: "awa" } })
        : Response.json({ data: { id: "serveur" } }, { status: 201 }),
    );

  it("lit la session puis envoie", async () => {
    await outboxWith("a");
    const fetcher = server();
    vi.stubGlobal("fetch", fetcher);
    vi.stubGlobal("navigator", {});

    expect(await syncOutbox()).toEqual({ sent: 1, retryAt: null });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("sans verrou du navigateur, deux demandes rapprochées ne font qu'un envoi", async () => {
    await outboxWith("a");
    const fetcher = server();
    vi.stubGlobal("fetch", fetcher);
    vi.stubGlobal("navigator", {});

    const [first, second] = await Promise.all([syncOutbox(), syncOutbox()]);

    expect(first).toBe(second);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["libre", {}, { sent: 1, retryAt: null }],
    ["pris par un autre onglet", null, { sent: 0, retryAt: null }],
  ])("verrou %s", async (_name, lock, expected) => {
    await outboxWith("a");
    vi.stubGlobal("fetch", server());
    const request = vi.fn((_key: string, _options: unknown, run: (held: unknown) => unknown) => run(lock));
    vi.stubGlobal("navigator", { locks: { request } });

    expect(await syncOutbox()).toEqual(expected);
    expect(request).toHaveBeenCalledWith("ptm-sync", { ifAvailable: true }, expect.any(Function));
  });
});
