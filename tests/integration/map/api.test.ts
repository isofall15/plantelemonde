/**
 * Les routes de la carte de bout en bout, sur la vraie base. Personne n'est connecté : ce sont des
 * routes publiques. Seul le service de géocodage est remplacé.
 */
import { randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { GET as citiesRoute } from "@/app/api/map/cities/route";
import { GET as placesRoute } from "@/app/api/map/places/route";
import { GET as treeRoute } from "@/app/api/map/plantations/[id]/route";
import { GET as viewRoute } from "@/app/api/map/plantations/route";
import { geocoder } from "@/constants/map";
import { clientIpHash } from "@/lib/security/ip";
import { apiRoutes } from "@/lib/security/route-policy";

import { cleanup, closePool, createUser, insertPlantation, sql, type PlantationStatus } from "../db/helpers/db";

const config = inject("supabase");
const origin = "http://localhost:3000";

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
type Answer<T> = {
  status: number;
  data: T;
  error?: { code: string; fields?: string[] };
  raw: string;
  headers: Headers;
};

/** Une adresse par test : les limites de débit se comptent par adresse. */
let ip = "";
const ips = new Set<string>();

async function call<T>(handler: unknown, path: string, params: Record<string, string> = {}): Promise<Answer<T>> {
  const response = await (handler as Handler)(
    new Request(`${origin}${path}`, { headers: { "x-vercel-forwarded-for": ip } }),
    { params: Promise.resolve(params) },
  );
  const raw = await response.text();
  const body = JSON.parse(raw) as { data: T; error?: { code: string; fields?: string[] } };
  return { status: response.status, data: body.data, error: body.error, raw, headers: response.headers };
}

type View = { mode: string; total: number; items: unknown[][]; latest: unknown[][] };
type Tree = {
  id: string;
  treeType: number;
  other: string | null;
  country: string;
  city: string | null;
  plantedOn: string;
  message: string | null;
  planter: string | null;
  photo: { src: string; width: number; height: number } | null;
};

// En plein Atlantique Sud : rien d'autre n'y est planté.
const box = "-20.2,-45.2,-19.8,-44.8";
const exact = { latitude: -45.001234, longitude: -20.005678 };

const view = (query = `bbox=${box}&zoom=13`) => call<View>(viewRoute, `/api/map/plantations?${query}`);
const tree = (id: string) => call<Tree>(treeRoute, `/api/map/plantations/${id}`, { id });
const cities = (q: string) => call<unknown[][]>(citiesRoute, `/api/map/cities?q=${encodeURIComponent(q)}`);
const places = (query: string) => call<{ name: string; box: number[] }[]>(placesRoute, `/api/map/places?${query}`);

let planter: { id: string; email: string };

function plant(status: PlantationStatus = "approved", fixture: { message?: string; country?: string } = {}) {
  return insertPlantation(planter.id, { status, ...exact, ...fixture });
}

const geocode = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const realFetch = globalThis.fetch;

beforeAll(async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.apiUrl);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", config.anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", config.serviceRoleKey);
  vi.stubEnv("IP_HASH_SALT", "sel-des-tests-d-integration");
  vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    return url.startsWith(geocoder.url) ? geocode(url, init) : realFetch(input, init);
  });
  planter = await createUser({ first_name: "Awa", last_name: "Diatta" });
});

beforeEach(() => {
  const octet = () => Math.floor(Math.random() * 250) + 1;
  ip = `10.${octet()}.${octet()}.${octet()}`;
  ips.add(ip);
  geocode.mockReset();
});

afterEach(async () => {
  await sql("delete from public.plantations where user_id = $1", [planter.id]);
  await sql("update public.profiles set status = 'active' where id = $1", [planter.id]);
  await sql("delete from public.rate_limits where key = 'map.places|service'");
});

afterAll(async () => {
  const keys = [...ips].map((address) => `%|ip:${clientIpHash(new Headers({ "x-vercel-forwarded-for": address }))}`);
  await sql("delete from public.rate_limits where key like any($1::text[])", [keys]);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await cleanup();
  await closePool();
});

describe("GET /api/map/plantations", () => {
  it("répond sans que personne soit connecté, en tableaux compacts", async () => {
    const id = await plant();

    const answer = await view();

    expect(answer.status, answer.raw).toBe(200);
    expect(answer.data).toEqual({
      mode: "points",
      total: 1,
      items: [[id, -20.01, -45]],
      latest: [[id, expect.any(Number), null, "SN", null, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)]],
    });
  });

  it("de loin, des groupes", async () => {
    await plant();
    await plant();

    const answer = await view("bbox=-24,-48,-16,-42&zoom=6");

    expect(answer.data).toMatchObject({ mode: "cells", total: 2, items: [[-20.01, -45, 2]] });
  });

  it("en mode économie de données, des groupes même de près", async () => {
    await plant();

    expect((await view(`bbox=${box}&zoom=13&saver=1`)).data).toMatchObject({ mode: "cells", total: 1 });
  });

  it("applique les filtres de l'adresse", async () => {
    await plant("approved", { country: "SN" });
    const french = await plant("approved", { country: "FR" });

    expect((await view(`bbox=${box}&zoom=13&country=FR`)).data.items).toEqual([[french, -20.01, -45]]);
    expect((await view(`bbox=${box}&zoom=13&continent=EU`)).data.total).toBe(1);
    expect((await view(`bbox=${box}&zoom=13&tree=32000`)).data.total).toBe(0);
    expect((await view(`bbox=${box}&zoom=13&recent=1`)).data.total).toBe(2);
  });

  it("un arbre qui n'est pas approuvé n'y est pas", async () => {
    await plant("pending");
    await plant("rejected");
    await plant("flagged");

    expect((await view()).data).toEqual({ mode: "points", total: 0, items: [], latest: [] });
  });

  it("le CDN garde la réponse une minute", async () => {
    const answer = await view();

    expect(answer.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=60, stale-while-revalidate=120");
  });

  it("ne contient ni position exacte, ni compte, ni e-mail, ni note de modération", async () => {
    const id = await plant();
    await sql("update public.plantations set moderation_note = 'note interne' where id = $1", [id]);

    for (const query of [`bbox=${box}&zoom=13`, "bbox=-24,-48,-16,-42&zoom=6"]) {
      const { raw } = await view(query);
      for (const secret of ["45.001234", "20.005678", planter.id, planter.email, "note interne"]) {
        expect(raw).not.toContain(secret);
      }
    }
  });

  it.each([
    ["sans emprise", "zoom=5", "query.bbox"],
    ["sans zoom", `bbox=${box}`, "query.zoom"],
    ["emprise à trois nombres", "bbox=1,2,3&zoom=5", "query.bbox"],
    ["emprise en toutes lettres", "bbox=a,b,c,d&zoom=5", "query.bbox"],
    ["emprise NaN", "bbox=NaN,0,1,1&zoom=5", "query.bbox"],
    ["emprise retournée", "bbox=10,0,5,1&zoom=5", "query.bbox"],
    ["emprise hors du monde", "bbox=-190,0,5,1&zoom=2", "query.bbox"],
    ["emprise trop grande pour le zoom", "bbox=-180,-85,180,85&zoom=12", "query.bbox"],
    ["zoom décimal", `bbox=${box}&zoom=12.5`, "query.zoom"],
    ["zoom trop grand", `bbox=${box}&zoom=25`, "query.zoom"],
    ["pays inconnu", `bbox=${box}&zoom=13&country=senegal`, "query.country"],
    ["continent inconnu", `bbox=${box}&zoom=13&continent=ZZ`, "query.continent"],
    ["type d'arbre illisible", `bbox=${box}&zoom=13&tree=baobab`, "query.tree"],
    ["filtre récent illisible", `bbox=${box}&zoom=13&recent=oui`, "query.recent"],
  ])("refuse : %s", async (_name, query, field) => {
    const answer = await view(query);

    expect(answer.status, answer.raw).toBe(400);
    expect(answer.error).toEqual({ code: "VALIDATION_FAILED", fields: expect.arrayContaining([field]) });
    expect(answer.headers.get("cache-control")).toBe("no-store");
  });

  it.each(["limit=5000", "max_results=5000", "status=pending"])("refuse un paramètre qu'elle ne connaît pas : %s", async (extra) => {
    expect((await view(`bbox=${box}&zoom=13&${extra}`)).status).toBe(400);
  });
});

describe("GET /api/map/plantations/[id]", () => {
  async function withPhoto(id: string) {
    const name = `${planter.id}/${id}/${randomUUID()}`;
    const [photo] = await sql<{ id: string }>(
      `insert into public.plantation_photos
         (plantation_id, storage_path, thumbnail_path, medium_path, dominant_color, width, height, size_bytes)
       values ($1, $2, $3, $2, '#1a7a4a', 960, 720, 1000) returning id`,
      [id, `${name}-960.webp`, `${name}-480.webp`],
    );
    await sql("update public.plantations set primary_photo_id = $2 where id = $1", [id, photo!.id]);
    return `${name}-480.webp`;
  }

  it("donne la fiche d'un arbre approuvé : planteur, message, miniature", async () => {
    const id = await plant("approved", { message: "Pour l'école de Diannah" });
    await sql("update public.plantations set city = 'Diannah' where id = $1", [id]);
    const thumbnail = await withPhoto(id);

    const answer = await tree(id);

    expect(answer.status, answer.raw).toBe(200);
    expect(answer.data).toEqual({
      id,
      treeType: expect.any(Number),
      other: null,
      country: "SN",
      city: "Diannah",
      plantedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      message: "Pour l'école de Diannah",
      planter: "Awa Diatta",
      planterId: planter.id,
      photo: { src: `${config.apiUrl}/storage/v1/object/public/plantation-public/${thumbnail}`, width: 480, height: 360 },
    });
  });

  it("sans photo, pas de photo", async () => {
    expect((await tree(await plant())).data.photo).toBeNull();
  });

  it("d'un compte suspendu, ni le nom ni la photo", async () => {
    const id = await plant();
    await withPhoto(id);
    await sql("update public.profiles set status = 'suspended' where id = $1", [planter.id]);

    const answer = await tree(id);

    expect(answer.status, answer.raw).toBe(200);
    expect(answer.data).toMatchObject({ planter: null, planterId: null, photo: null });
    expect(answer.raw).not.toContain(planter.id);
  });

  it("ne contient ni position, ni e-mail, ni note de modération", async () => {
    const id = await plant();
    await sql("update public.plantations set moderation_note = 'note interne' where id = $1", [id]);

    const { raw } = await tree(id);

    for (const secret of ["45.001234", "20.005678", "latitude", "longitude", planter.email, "note interne"]) {
      expect(raw).not.toContain(secret);
    }
  });

  it.each(["pending", "rejected", "flagged"] as const)("un arbre %s est introuvable", async (status) => {
    const answer = await tree(await plant(status));

    expect(answer).toMatchObject({ status: 404, error: { code: "NOT_FOUND" } });
  });

  it("un identifiant qui n'existe pas est introuvable", async () => {
    expect(await tree(randomUUID())).toMatchObject({ status: 404, error: { code: "NOT_FOUND" } });
  });

  it("un identifiant illisible est refusé", async () => {
    expect(await tree("12")).toMatchObject({ status: 400, error: { code: "VALIDATION_FAILED" } });
  });

  it("le CDN garde la fiche une minute", async () => {
    const answer = await tree(await plant());

    expect(answer.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=60, stale-while-revalidate=120");
  });
});

describe("GET /api/map/cities", () => {
  it("trouve une ville déjà plantée", async () => {
    const id = await plant();
    await sql("update public.plantations set city = 'Zzkafountine' where id = $1", [id]);

    const answer = await cities("zzkaf");

    expect(answer.status, answer.raw).toBe(200);
    expect(answer.data).toEqual([["Zzkafountine", "SN", -20.01, -45]]);
    expect(answer.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=300, stale-while-revalidate=600");
  });

  it("ne trouve pas la ville d'un arbre en attente", async () => {
    const id = await plant("pending");
    await sql("update public.plantations set city = 'Zzsecrete' where id = $1", [id]);

    expect((await cities("zzsec")).data).toEqual([]);
  });

  it.each(["", "z", " z ", "x".repeat(121)])("refuse « %s »", async (query) => {
    expect(await cities(query)).toMatchObject({ status: 400, error: { code: "VALIDATION_FAILED" } });
  });
});

describe("GET /api/map/places", () => {
  const found = () =>
    geocode.mockResolvedValue(
      Response.json([{ display_name: "Kafountine, Ziguinchor, Sénégal", boundingbox: ["12.88", "12.96", "-16.79", "-16.70"] }]),
    );

  it("relaie la recherche et rend le nom et l'emprise", async () => {
    found();

    const answer = await places("q=kafountine&locale=fr");

    expect(answer.status, answer.raw).toBe(200);
    expect(answer.data).toEqual([{ name: "Kafountine, Ziguinchor, Sénégal", box: [-16.79, 12.88, -16.7, 12.96] }]);
    expect(answer.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=86400, stale-while-revalidate=86400");
  });

  it("n'envoie au service que la recherche et la langue, rien du visiteur", async () => {
    found();

    await places("q=kafountine&locale=en");

    expect(geocode).toHaveBeenCalledTimes(1);
    const [url, init] = geocode.mock.calls[0]!;
    expect(Object.fromEntries(new URL(url).searchParams)).toEqual({
      q: "kafountine",
      format: "jsonv2",
      limit: "5",
      "accept-language": "en",
    });
    const sent = new Headers(init?.headers);
    expect([...sent.keys()]).toEqual(["user-agent"]);
    expect(JSON.stringify([url, [...sent]])).not.toContain(ip);
  });

  it("n'appelle le service qu'une fois par seconde, pour tout le site", async () => {
    found();
    await sql(
      `insert into public.rate_limits (key, window_start, counter) values ('map.places|service', now() + interval '1 minute', 1)
       on conflict (key) do update set window_start = excluded.window_start, counter = excluded.counter, blocked_until = null`,
    );

    const answer = await places("q=kafountine&locale=fr");

    expect(answer).toMatchObject({ status: 429, error: { code: "RATE_LIMITED" } });
    expect(geocode).not.toHaveBeenCalled();
  });

  it.each([
    ["le service est en panne", () => geocode.mockResolvedValue(new Response("", { status: 500 }))],
    ["le service ne répond pas", () => geocode.mockRejectedValue(new TypeError("fetch failed"))],
    ["le service répond autre chose", () => geocode.mockResolvedValue(Response.json({ surprise: true }))],
  ])("%s : indisponible, sans détail", async (_name, arrange) => {
    arrange();

    const answer = await places("q=kafountine&locale=fr");

    expect(answer).toMatchObject({ status: 503, error: { code: "SERVICE_UNAVAILABLE" } });
    expect(answer.raw).not.toContain(geocoder.url);
  });

  it.each(["q=k&locale=fr", "locale=fr", "q=kafountine", "q=kafountine&locale=xx"])("refuse « %s » sans appeler le service", async (query) => {
    expect((await places(query)).status).toBe(400);
    expect(geocode).not.toHaveBeenCalled();
  });
});

describe("limitation de débit", () => {
  it.each([
    ["GET /api/map/plantations", () => view()],
    ["GET /api/map/plantations/[id]", () => tree(randomUUID())],
    ["GET /api/map/cities", () => cities("kaf")],
    ["GET /api/map/places", () => places("q=kafountine&locale=fr")],
  ] as const)("%s répond 429 au-delà de sa limite", async (route, request) => {
    const key = `${route}|ip:${clientIpHash(new Headers({ "x-vercel-forwarded-for": ip }))}`;
    await sql("insert into public.rate_limits (key, window_start, counter) values ($1, now(), $2)", [
      key,
      apiRoutes[route].rateLimit.max,
    ]);

    const answer = await request();

    expect(answer.status, answer.raw).toBe(429);
    expect(answer.error?.code).toBe("RATE_LIMITED");
    expect(Number(answer.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});
