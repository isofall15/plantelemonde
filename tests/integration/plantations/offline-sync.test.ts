/**
 * L'envoi différé contre les vraies routes, la vraie base et le vrai stockage : un arbre gardé sur
 * le téléphone n'arrive qu'une fois, et jamais sous un autre compte.
 */
import "fake-indexeddb/auto";

import { randomUUID } from "node:crypto";

import { IDBFactory } from "fake-indexeddb";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { GET as sessionRoute } from "@/app/api/auth/session/route";
import { POST as createRoute } from "@/app/api/plantations/route";
import { createOutbox } from "@/lib/offline/outbox";
import { createOutboxSender, readSessionAccount, runSync } from "@/lib/offline/sync";
import type { PlantationSubmission } from "@/lib/offline/submitter";

import { cleanup, closePool, createActor, daysFromToday, service, sql, treeTypeId, type Actor } from "../db/helpers/db";
import { sessionOf, type Cookie } from "../db/helpers/session";

const request = vi.hoisted(() => ({ cookies: [] as { name: string; value: string }[] }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => request.cookies, set: () => {} }),
}));
vi.mock("next/cache", () => ({ revalidateTag: () => {} }));

const config = inject("supabase");
const origin = "http://localhost:3000";

type Person = Actor & { cookies: Cookie[]; ip: string };
const people: Person[] = [];

async function person(): Promise<Person> {
  const actor = await createActor([]);
  const octet = () => Math.floor(Math.random() * 250) + 1;
  const created = { ...actor, cookies: await sessionOf(actor), ip: `10.${octet()}.${octet()}.${octet()}` };
  people.push(created);
  return created;
}

let awa: Person;
let ousmane: Person;
let mango: number;
let photo: Buffer;

/** Le `fetch` du navigateur de cette personne : ses cookies, et les vraies routes. */
function browserOf(as: Person, { loseResponse = false } = {}) {
  let lose = loseResponse;
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    request.cookies = as.cookies;
    const headers = new Headers(init?.headers);
    headers.set("origin", origin);
    headers.set("host", "localhost:3000");
    headers.set("x-vercel-forwarded-for", as.ip);
    const path = String(input);
    const route = path === "/api/auth/session" ? sessionRoute : createRoute;
    const response = await route(new Request(`${origin}${path}`, { ...init, headers }), {
      params: Promise.resolve({}),
    });
    if (lose && path === "/api/plantations") {
      lose = false;
      // Le serveur a tout enregistré, mais la réponse n'arrive jamais au téléphone.
      throw new TypeError("réseau coupé");
    }
    return response;
  };
}

const draft = (): PlantationSubmission => ({
  clientId: randomUUID(),
  photo: new Blob([new Uint8Array(photo)], { type: "image/jpeg" }),
  data: {
    tree_type_id: mango,
    country_code: "SN",
    city: "Kafountine",
    latitude: 12.923456,
    longitude: -16.743219,
    location_source: "gps",
    accuracy_m: 8,
    planted_on: daysFromToday(-1),
    message: null,
  },
});

const sync = (as: Person, fetcher: typeof fetch, now?: () => number) =>
  runSync({
    outbox: createOutbox(),
    account: () => readSessionAccount(fetcher),
    send: createOutboxSender(fetcher),
    ...(now ? { now } : {}),
  });

const declarations = async (as: Person) =>
  sql<{ client_id: string }>("select client_id from public.plantations where user_id = $1 order by declared_at", [as.id]);

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.apiUrl);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", config.anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", config.serviceRoleKey);
  vi.stubEnv("IP_HASH_SALT", "sel-des-tests-d-integration");
  vi.stubEnv("VERCEL", "1");

  [mango, photo] = await Promise.all([
    treeTypeId("mango"),
    sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 30, g: 130, b: 50 } } })
      .jpeg()
      .toBuffer(),
  ]);
});

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  [awa, ousmane] = await Promise.all([person(), person()]);
});

afterAll(async () => {
  for (const { id } of people) {
    const rows = await sql<{ name: string }>(
      "select name from storage.objects where bucket_id = 'plantation-pending' and starts_with(name, $1)",
      [`${id}/`],
    );
    if (rows.length > 0) await service.storage.from("plantation-pending").remove(rows.map((row) => row.name));
  }
  vi.unstubAllEnvs();
  await cleanup();
  await closePool();
});

describe("envoi différé", () => {
  it("deux arbres gardés partent dans l'ordre", async () => {
    const first = draft();
    const second = draft();
    await createOutbox().add(awa.id, first, 1);
    await createOutbox().add(awa.id, second, 2);

    expect(await sync(awa, browserOf(awa))).toEqual({ sent: 2, retryAt: null });

    expect((await declarations(awa)).map((row) => row.client_id)).toEqual([first.clientId, second.clientId]);
  });

  it("réponse perdue puis nouvel essai : un seul arbre sur le serveur", async () => {
    const tree = draft();
    await createOutbox().add(awa.id, tree, Date.now());
    const fetcher = browserOf(awa, { loseResponse: true });

    expect(await sync(awa, fetcher)).toMatchObject({ sent: 0 });
    expect(await declarations(awa)).toHaveLength(1);

    expect(await sync(awa, fetcher, () => Date.now() + 60 * 60 * 1000)).toEqual({ sent: 1, retryAt: null });
    expect((await declarations(awa)).map((row) => row.client_id)).toEqual([tree.clientId]);
  });

  it("le serveur refuse l'arbre d'un compte envoyé avec la session d'un autre", async () => {
    await createOutbox().add(awa.id, draft(), 1);
    const [item] = await createOutbox().all();

    // La session a changé entre la vérification et l'envoi : l'en-tête arrête tout.
    const result = await createOutboxSender(browserOf(ousmane))(item!);

    expect(result).toMatchObject({ status: "failed", reason: "unauthenticated" });
    expect(await declarations(ousmane)).toHaveLength(0);
    expect(await declarations(awa)).toHaveLength(0);
  });

  it("session expirée : la file est gardée, puis part après la reconnexion", async () => {
    await createOutbox().add(awa.id, draft(), 1);
    const expired = { ...awa, cookies: [] };

    expect(await sync(awa, browserOf(expired))).toEqual({ sent: 0, retryAt: null });
    expect((await createOutbox().all()).map((each) => each.status)).toEqual(["needsLogin"]);

    expect(await sync(awa, browserOf(awa))).toEqual({ sent: 1, retryAt: null });
    expect(await declarations(awa)).toHaveLength(1);
  });
});
