/**
 * La route de la galerie de bout en bout, sur la vraie base. Personne n'est connecté : c'est une
 * route publique, qui ne lit que par la fonction `gallery_page`.
 */
import { randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { GET as galleryRoute } from "@/app/api/gallery/route";
import { galleryLimits } from "@/constants/gallery";
import type { GalleryCard } from "@/lib/gallery/types";
import { clientIpHash } from "@/lib/security/ip";
import { apiRoutes } from "@/lib/security/route-policy";

import {
  cleanup,
  closePool,
  createUser,
  insertPlantation,
  sql,
  treeTypeId,
  type PlantationStatus,
} from "../db/helpers/db";

const config = inject("supabase");
const origin = "http://localhost:3000";

type Answer = {
  status: number;
  items: GalleryCard[];
  nextCursor: string | null;
  error?: { code: string; fields?: string[] };
  raw: string;
  headers: Headers;
};

/** Une adresse par test : les limites de débit se comptent par adresse. */
let ip = "";
const ips = new Set<string>();
let planter: { id: string; email: string };

async function gallery(query: Record<string, string> = {}): Promise<Answer> {
  const params = new URLSearchParams({ locale: "fr", planter: planter.id, ...query });
  for (const [key, value] of Object.entries(query)) if (value === "") params.delete(key);
  const response = await galleryRoute(
    new Request(`${origin}/api/gallery?${params}`, { headers: { "x-vercel-forwarded-for": ip } }),
    { params: Promise.resolve({}) } as never,
  );
  const raw = await response.text();
  const body = JSON.parse(raw) as {
    data?: { items: GalleryCard[]; nextCursor: string | null };
    error?: { code: string; fields?: string[] };
  };
  return {
    status: response.status,
    items: body.data?.items ?? [],
    nextCursor: body.data?.nextCursor ?? null,
    error: body.error,
    raw,
    headers: response.headers,
  };
}

function plant(status: PlantationStatus = "approved", fixture: Parameters<typeof insertPlantation>[1] = {}) {
  return insertPlantation(planter.id, { status, photo: true, ...fixture });
}

beforeAll(async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.apiUrl);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", config.anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", config.serviceRoleKey);
  vi.stubEnv("IP_HASH_SALT", "sel-des-tests-d-integration");
  planter = await createUser({ first_name: "Awa", last_name: "Diatta" });
});

beforeEach(() => {
  const octet = () => Math.floor(Math.random() * 250) + 1;
  ip = `10.${octet()}.${octet()}.${octet()}`;
  ips.add(ip);
});

afterEach(async () => {
  await sql("delete from public.plantations where user_id = $1", [planter.id]);
  await sql("update public.profiles set status = 'active' where id = $1", [planter.id]);
});

afterAll(async () => {
  const keys = [...ips].map((address) => `%|ip:${clientIpHash(new Headers({ "x-vercel-forwarded-for": address }))}`);
  await sql("delete from public.rate_limits where key like any($1::text[])", [keys]);
  vi.unstubAllEnvs();
  await cleanup();
  await closePool();
});

describe("GET /api/gallery", () => {
  it("répond sans que personne soit connecté, avec la carte de l'arbre et de son planteur", async () => {
    const id = await plant("approved", { city: "Kafountine", message: "Pour ma fille" });

    const answer = await gallery();

    expect(answer.status, answer.raw).toBe(200);
    expect(answer.items).toHaveLength(1);
    expect(answer.items[0]).toMatchObject({
      id,
      country: "Sénégal",
      city: "Kafountine",
      message: "Pour ma fille",
      planter: { id: planter.id, name: "Awa Diatta", avatar: null },
    });
    expect(answer.nextCursor).toBeNull();
  });

  it("donne la miniature et la variante moyenne, adresses publiques du stockage", async () => {
    await plant();

    const { photo } = (await gallery()).items[0]!;

    expect(photo.thumbnail.src).toMatch(
      new RegExp(`^${config.apiUrl}/storage/v1/object/public/plantation-public/${planter.id}/.+-480\\.webp$`),
    );
    expect(photo.medium.src).toMatch(/-960\.webp$/);
    expect([photo.width, photo.height]).toEqual([480, 360]);
    expect(photo.color).toBe("#2e9e65");
  });

  it("nomme l'espèce et le pays dans la langue demandée", async () => {
    await plant("approved", { tree: "baobab", country: "SN" });

    expect((await gallery({ locale: "en" })).items[0]).toMatchObject({ tree: "Baobab", country: "Senegal" });
    expect((await gallery({ locale: "fr" })).items[0]).toMatchObject({ country: "Sénégal" });
  });

  it("ne montre que des arbres approuvés qui ont une photo, et seulement ceux d'un compte actif", async () => {
    await plant("pending");
    await plant("rejected");
    await plant("flagged");
    await plant("approved", { photo: false });
    const shown = await plant();

    expect((await gallery()).items.map((card) => card.id)).toEqual([shown]);

    await sql("update public.profiles set status = 'suspended' where id = $1", [planter.id]);
    expect((await gallery()).items).toEqual([]);
  });

  it("fait disparaître un arbre dès qu'il est refusé, signalé ou supprimé", async () => {
    const refused = await plant();
    const deleted = await plant();
    expect((await gallery()).items).toHaveLength(2);

    await sql("update public.plantations set status = 'rejected' where id = $1", [refused]);
    expect((await gallery()).items.map((card) => card.id)).toEqual([deleted]);

    await sql("delete from public.plantations where id = $1", [deleted]);
    expect((await gallery()).items).toEqual([]);
  });

  it("ne contient ni e-mail, ni position exacte, ni note de modération, ni statut", async () => {
    const id = await plant();
    await sql(
      `update public.plantations
          set moderation_note = 'note interne', latitude = 12.987654, longitude = -16.123456
        where id = $1`,
      [id],
    );

    const { raw } = await gallery();

    for (const secret of [planter.email, "note interne", "12.987654", "16.123456", "moderation", "latitude", "longitude"]) {
      expect(raw).not.toContain(secret);
    }
    const [card] = JSON.parse(raw).data.items;
    expect(Object.keys(card).sort()).toEqual(
      ["city", "country", "id", "message", "photo", "plantedOn", "planter", "social", "tree"].sort(),
    );
    // Des nombres seulement : ni qui a réagi, ni ce qui a été écrit.
    expect(card.social).toEqual({ comments: 0, encouragement: 0, bravo: 0, seedling: 0, heart: 0 });
  });

  it("garde le CDN une minute", async () => {
    expect((await gallery()).headers.get("cache-control")).toBe("public, max-age=0, s-maxage=60, stale-while-revalidate=120");
  });

  it("lit toute la galerie page après page, sans doublon ni oubli", async () => {
    const planted: string[] = [];
    for (let day = 0; day < 30; day++) {
      // Dates qui se répètent : des arbres du même jour doivent rester dans l'ordre, d'une page à l'autre.
      planted.push(await plant("approved", { plantedOn: `2026-11-${String(1 + (day % 10)).padStart(2, "0")}` }));
    }

    const seen: string[] = [];
    let cursor = "";
    const sizes: number[] = [];
    for (let guard = 0; guard < 10; guard++) {
      const answer = await gallery(cursor ? { cursor } : {});
      expect(answer.status, answer.raw).toBe(200);
      sizes.push(answer.items.length);
      seen.push(...answer.items.map((card) => card.id));
      if (!answer.nextCursor) break;
      cursor = answer.nextCursor;
    }

    expect(sizes).toEqual([12, 12, 6]);
    expect(new Set(seen).size).toBe(30);
    expect([...seen].sort()).toEqual([...planted].sort());
  });

  it("trie du plus récent au plus ancien, ou l'inverse", async () => {
    const old = await plant("approved", { plantedOn: "2026-01-05" });
    const recent = await plant("approved", { plantedOn: "2026-06-05" });

    expect((await gallery()).items.map((card) => card.id)).toEqual([recent, old]);
    expect((await gallery({ sort: "old" })).items.map((card) => card.id)).toEqual([old, recent]);
  });

  it("filtre par pays, continent et espèce", async () => {
    const senegal = await plant("approved", { country: "SN", tree: "baobab" });
    const france = await plant("approved", { country: "FR", tree: "mango" });
    const baobab = await treeTypeId("baobab");

    expect((await gallery({ country: "FR" })).items.map((card) => card.id)).toEqual([france]);
    expect((await gallery({ continent: "AF" })).items.map((card) => card.id)).toEqual([senegal]);
    expect((await gallery({ tree: String(baobab) })).items.map((card) => card.id)).toEqual([senegal]);
    expect((await gallery({ country: "FR", tree: String(baobab) })).items).toEqual([]);
  });

  it("cherche une ville sans tenir compte des accents ni de la casse, et ne prend pas % pour un joker", async () => {
    const city = `Éléphant${randomUUID().slice(0, 6)}`;
    const id = await plant("approved", { city });
    await plant("approved", { city: "Ailleurs" });

    expect((await gallery({ q: city.slice(0, 6).toLowerCase().replace("é", "e") })).items.map((card) => card.id)).toEqual([id]);
    expect((await gallery({ q: "%%" })).items).toEqual([]);
  });

  it("limite la liste à un seul planteur quand on le demande, et ne le trouve pas s'il n'a rien de visible", async () => {
    await plant();
    const stranger = randomUUID();

    expect((await gallery({ planter: stranger })).items).toEqual([]);
  });

  it("donne des cartes vides, sans erreur, quand rien ne correspond", async () => {
    const answer = await gallery({ country: "NZ" });

    expect(answer).toMatchObject({ status: 200, items: [], nextCursor: null });
  });

  it.each([
    ["sans langue", { locale: "" }, "query.locale"],
    ["langue inconnue", { locale: "xx" }, "query.locale"],
    ["pays en minuscules", { country: "sn" }, "query.country"],
    ["continent inconnu", { continent: "ZZ" }, "query.continent"],
    ["espèce illisible", { tree: "baobab" }, "query.tree"],
    ["espèce hors de la plage", { tree: "99999" }, "query.tree"],
    ["recherche d'une lettre", { q: "a" }, "query.q"],
    ["recherche trop longue", { q: "x".repeat(61) }, "query.q"],
    ["tri inconnu", { sort: "random" }, "query.sort"],
    ["planteur qui n'est pas un identifiant", { planter: "1 or 1=1" }, "query.planter"],
    ["curseur aux caractères interdits", { cursor: "a'; drop table plantations; --" }, "query.cursor"],
    ["curseur trop long", { cursor: "a".repeat(201) }, "query.cursor"],
    ["curseur de la bonne forme mais illisible", { cursor: "abcdef" }, "query.cursor"],
  ])("refuse : %s", async (_name, query, field) => {
    const answer = await gallery(query as Record<string, string>);

    expect(answer.status, answer.raw).toBe(400);
    expect(answer.error).toEqual({ code: "VALIDATION_FAILED", fields: expect.arrayContaining([field]) });
    expect(answer.headers.get("cache-control")).toBe("no-store");
  });

  it.each(["limit=5000", "page_size=500", "status=pending", "skip=100", "filters=%7B%7D"])(
    "refuse un paramètre qu'elle ne connaît pas : %s",
    async (extra) => {
      const [key, value] = extra.split("=") as [string, string];

      expect((await gallery({ [key]: decodeURIComponent(value) })).status).toBe(400);
    },
  );

  it("rend au plus une page, quelle que soit la demande", async () => {
    for (let index = 0; index < galleryLimits.pageSize + 3; index++) await plant();

    expect((await gallery()).items).toHaveLength(galleryLimits.pageSize);
  });
});

describe("limitation de débit", () => {
  it("GET /api/gallery répond 429 au-delà de sa limite", async () => {
    const key = `GET /api/gallery|ip:${clientIpHash(new Headers({ "x-vercel-forwarded-for": ip }))}`;
    await sql("insert into public.rate_limits (key, window_start, counter) values ($1, now(), $2)", [
      key,
      apiRoutes["GET /api/gallery"].rateLimit.max,
    ]);

    const answer = await gallery();

    expect(answer.status, answer.raw).toBe(429);
    expect(answer.error?.code).toBe("RATE_LIMITED");
    expect(Number(answer.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});
