/**
 * La marketplace de bout en bout : les vraies routes, la vraie base et le vrai stockage. Seuls les
 * cookies et le cache de Next.js sont simulés.
 */
import { randomUUID } from "node:crypto";

import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { POST as startRoute } from "@/app/api/conversations/route";
import { POST as saveKeyRoute } from "@/app/api/messaging/key/route";
import { PATCH as updateRoute, DELETE as deleteRoute } from "@/app/api/products/[id]/route";
import { POST as clickRoute } from "@/app/api/products/[id]/whatsapp-click/route";
import { GET as listRoute, POST as createRoute } from "@/app/api/products/route";
import { POST as reportRoute } from "@/app/api/reports/route";
import { POST as closeRoute } from "@/app/api/shops/[id]/close/route";
import { PRODUCT_PHOTO_BUCKET } from "@/constants/storage";
import type { CurrentUser } from "@/lib/auth/current-user";
import { createKeyPair, randomBytes, toBase64 } from "@/lib/messaging/crypto";
import type { ProductPage } from "@/lib/products/types";
import { listReportQueue, resolveReport } from "@/services/admin/reports";
import { readContext } from "@/services/messaging/contexts";

import { cleanup, closePool, createActor, insertPlantation, service, sql, type Actor } from "../db/helpers/db";
import { sessionOf, type Cookie } from "../db/helpers/session";

const request = vi.hoisted(() => ({ cookies: [] as { name: string; value: string }[] }));
const revalidated = vi.hoisted(() => [] as string[]);

vi.mock("next/cache", () => ({
  revalidateTag: (tag: string) => void revalidated.push(tag),
  unstable_cache: <T,>(read: T) => read,
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => request.cookies, set: () => {} }) }));

const origin = "http://localhost:3000";
const config = inject("supabase");

type Person = Actor & { cookies: Cookie[] };

let awa: Person;
let ousmane: Person;
let shopId: string;
const owners: string[] = [];
/** Un pays que les autres essais n'emploient pas pour leurs produits. */
const COUNTRY = "GW";

function environment() {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.apiUrl);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", config.anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", config.serviceRoleKey);
  vi.stubEnv("IP_HASH_SALT", "sel-des-tests-d-integration");
}

async function person(roles: Parameters<typeof createActor>[0] = []): Promise<Person> {
  const actor = await createActor(roles);
  owners.push(actor.id);
  return { ...actor, cookies: await sessionOf(actor) };
}

/** Une boutique ouverte et payée pour vingt jours. */
async function openShop(owner: Person): Promise<string> {
  await insertPlantation(owner.id, { status: "approved" });
  const [row] = await sql<{ id: string }>(
    `insert into public.shops (owner_id, name, address, country_code, city, phone, description, status, activated_at)
     values ($1, 'Pépinière des essais', 'Marché', 'SN', $2, '+221771234567', 'Plants', 'active', now())
     returning id`,
    [owner.id, `Ville ${randomUUID().slice(0, 8)}`],
  );
  await sql(
    `insert into public.shop_subscriptions (shop_id, tx_ref, status, amount_minor, currency, period_start, expires_at)
     values ($1, $2, 'active', 328000, 'XOF', now() - interval '10 days', now() + interval '20 days')`,
    [row!.id, `SUB-${randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`],
  );
  return row!.id;
}

beforeAll(async () => {
  environment();
  [awa, ousmane] = await Promise.all([person(), person()]);
  shopId = await openShop(awa);
});

beforeEach(async () => {
  environment();
  revalidated.length = 0;
  request.cookies = [];
  await sql("delete from public.rate_limits");
});

afterAll(async () => {
  const shops = await sql<{ id: string }>("select id from public.shops where owner_id = any($1::uuid[])", [owners]);
  const ids = shops.map((shop) => shop.id);
  await sql("delete from public.reports where target_type = 'product' and reporter_id = any($1::uuid[])", [owners]);
  await sql("delete from public.conversations where user_low = any($1::uuid[]) or user_high = any($1::uuid[])", [owners]);
  await sql("delete from public.shop_subscriptions where shop_id = any($1::uuid[])", [ids]);
  await sql("delete from public.shops where id = any($1::uuid[])", [ids]);
  await cleanup();
  await closePool();
});

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
type Failure = { code: string; fields?: string[] };
type Answer<T> = { status: number; data: T; error?: Failure };

async function call<T>(
  handler: unknown,
  as: Person | null,
  path: string,
  init: RequestInit = {},
  params: Record<string, string> = {},
): Promise<Answer<T>> {
  request.cookies = as?.cookies ?? [];
  const headers = { origin, host: "localhost:3000", ...(init.headers as Record<string, string> | undefined) };
  const response = await (handler as Handler)(new Request(`${origin}${path}`, { ...init, headers }), {
    params: Promise.resolve(params),
  });
  const body = (await response.json()) as { data: T; error?: Failure };
  return { status: response.status, data: body.data, error: body.error };
}

const json = (body: object) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

const values = (changes: Record<string, unknown> = {}) => ({
  shopId,
  acceptsRules: true,
  name: "Compost mûr",
  description: "Sac de cinq kilos.",
  price: "2 500",
  currency: "XOF",
  categoryId: "14",
  countryCode: COUNTRY,
  city: "Bissau",
  dialCode: "+221",
  phone: "77 123 45 67",
  ...changes,
});

const picture = () =>
  sharp({ create: { width: 1200, height: 800, channels: 3, background: { r: 30, g: 130, b: 50 } } })
    .jpeg()
    .toBuffer();

function form(data: object, photos: Uint8Array[] = []) {
  const body = new FormData();
  body.set("data", JSON.stringify(data));
  for (const [index, photo] of photos.entries()) {
    body.append("photo", new File([new Uint8Array(photo)], `photo-${index}.jpg`, { type: "image/jpeg" }));
  }
  return body;
}

const create = (as: Person | null, data: object, photos?: Uint8Array[]) =>
  call<{ id: string }>(createRoute, as, "/api/products", { method: "POST", body: form(data, photos) });

async function newProduct(changes: Record<string, unknown> = {}, photos?: Uint8Array[]) {
  const answer = await create(awa, values(changes), photos);
  expect(answer.status).toBe(201);
  return answer.data.id;
}

const update = (as: Person | null, id: string, data: object, photos?: Uint8Array[]) =>
  call(updateRoute, as, `/api/products/${id}`, { method: "PATCH", body: form(data, photos) }, { id });

const remove = (as: Person | null, id: string) =>
  call(deleteRoute, as, `/api/products/${id}`, { method: "DELETE" }, { id });

const list = (query: string) => call<ProductPage>(listRoute, null, `/api/products?country=${COUNTRY}&${query}`);

const photoRows = (id: string) =>
  sql<{ id: string; position: number; medium_path: string }>(
    "select id, position, medium_path from public.product_photos where product_id = $1 order by position",
    [id],
  );

/** Les fichiers gardés dans le dossier d'un produit. */
const files = async (ownerId: string, productId: string) =>
  (await service.storage.from(PRODUCT_PHOTO_BUCKET).list(`${ownerId}/${productId}`)).data?.length ?? 0;

const emptyShop = () => sql("delete from public.products where shop_id = $1", [shopId]);

describe("publier un produit", () => {
  it("enregistre le produit et ré-encode ses deux photos, que tout le monde peut lire", async () => {
    const id = await newProduct({}, [await picture(), await picture()]);

    const [row] = await sql<{ price: string; whatsapp: string; status: string }>(
      "select price, whatsapp, status from public.products where id = $1",
      [id],
    );
    expect(row).toMatchObject({ price: "2500.00", whatsapp: "+221771234567", status: "published" });
    const photos = await photoRows(id);
    expect(photos.map((photo) => photo.position)).toEqual([1, 2]);
    const url = service.storage.from(PRODUCT_PHOTO_BUCKET).getPublicUrl(photos[0]!.medium_path).data.publicUrl;
    const served = await fetch(url);
    expect(served.headers.get("content-type")).toBe("image/webp");
    expect((await sharp(Buffer.from(await served.arrayBuffer())).metadata()).width).toBe(960);
    expect(revalidated).toContain("products");
    await expect(
      sql("select 1 from public.audit_logs where action = 'product.created' and entity_id = $1", [id]),
    ).resolves.toHaveLength(1);
  });

  it("refuse une troisième photo et un fichier qui n'est pas une image", async () => {
    await emptyShop();
    const three = await create(awa, values(), [await picture(), await picture(), await picture()]);
    expect(three.status).toBeGreaterThanOrEqual(400);

    const text = await create(awa, values(), [new TextEncoder().encode("pas une image")]);
    expect(text.status).toBeGreaterThanOrEqual(400);
    await expect(sql("select 1 from public.products where shop_id = $1", [shopId])).resolves.toHaveLength(0);
  });

  it("refuse le seizième produit", async () => {
    await emptyShop();
    await sql(
      `insert into public.products (shop_id, name, price, currency, description, category_id, country_code, city, whatsapp)
       select $1, 'Produit ' || n, 100, 'XOF', 'Essai', 1, $2, 'Bissau', '+221771234567' from generate_series(1, 15) n`,
      [shopId, COUNTRY],
    );

    const answer = await create(awa, values());

    expect(answer).toMatchObject({ status: 409, error: { code: "PRODUCT_LIMIT" } });
    await emptyShop();
  });

  it.each([
    [{ categoryId: "17" }, "body.categoryId"],
    [{ currency: "BTC" }, "body.currency"],
    [{ phone: "12 34" }, "body.phone"],
    [{ price: "2,5" }, "body.price"],
    [{ acceptsRules: false }, "body.acceptsRules"],
  ])("refuse %o", async (change, field) => {
    const answer = await create(awa, values(change));

    expect(answer).toMatchObject({ status: 400, error: { code: "VALIDATION_FAILED" } });
    expect(answer.error!.fields).toContain(field);
  });

  it("refuse un visiteur, la boutique d'autrui et une boutique fermée au public", async () => {
    expect((await create(null, values())).status).toBe(401);
    expect((await create(ousmane, values())).status).toBe(404);

    await sql("update public.shop_subscriptions set expires_at = now() - interval '1 day' where shop_id = $1", [shopId]);
    const closed = await create(awa, values());
    expect(closed).toMatchObject({ status: 403, error: { code: "SHOP_INACTIVE" } });
    await sql("update public.shop_subscriptions set expires_at = now() + interval '20 days' where shop_id = $1", [shopId]);
  });

  it("refuse une demande venue d'un autre site", async () => {
    const answer = await call(createRoute, awa, "/api/products", {
      method: "POST",
      headers: { origin: "https://ailleurs.test" },
      body: form(values()),
    });

    expect(answer.status).toBe(403);
  });
});

describe("la liste publique", () => {
  it("filtre, trie et pagine sans doublon", async () => {
    await emptyShop();
    await newProduct({ name: "Semences de mil", categoryId: "1", price: "500" });
    await newProduct({ name: "Miel de mangrove", categoryId: "7", price: "3000", city: "Cacheu" });
    await newProduct({ name: "Engrais de poisson", price: "1500" });

    const all = await list("");
    expect(all.status).toBe(200);
    expect(all.data.items).toHaveLength(3);
    expect((await list("category=7")).data.items.map((item) => item.name)).toEqual(["Miel de mangrove"]);
    expect((await list("city=Cach")).data.items).toHaveLength(1);
    expect((await list("q=semen")).data.items.map((item) => item.name)).toEqual(["Semences de mil"]);
    expect((await list("currency=XOF&min=1000&max=2000")).data.items.map((item) => item.price)).toEqual([1500]);
    expect((await list("currency=XOF&sort=price_desc")).data.items.map((item) => item.price)).toEqual([3000, 1500, 500]);
    expect((await list("")).data.items.every((item) => !("whatsapp" in item))).toBe(true);
  });

  it("refuse un paramètre inconnu et un curseur fabriqué", async () => {
    expect((await list("status=suspended")).status).toBe(400);
    expect((await list("cursor=bidon")).status).toBe(400);
  });
});

describe("corriger et retirer", () => {
  it("remplace une photo, et ne touche jamais au produit d'autrui", async () => {
    await emptyShop();
    const id = await newProduct({}, [await picture(), await picture()]);
    const [first] = await photoRows(id);
    const data = { ...values({ name: "Compost affiné" }), removePhotos: [first!.id] };

    expect((await update(ousmane, id, data)).status).toBe(404);
    expect((await update(null, id, data)).status).toBe(401);
    expect((await update(awa, id, data, [await picture()])).status).toBe(200);

    expect((await photoRows(id)).map((photo) => photo.position)).toEqual([1, 2]);
    expect(await files(awa.id, id)).toBe(4);
    expect((await remove(ousmane, id)).status).toBe(404);
    expect((await remove(awa, id)).status).toBe(200);
    expect(await files(awa.id, id)).toBe(0);
    const [row] = await sql<{ status: string; whatsapp: string | null }>(
      "select status, whatsapp from public.products where id = $1",
      [id],
    );
    expect(row).toEqual({ status: "deleted", whatsapp: null });
    expect((await remove(awa, id)).status).toBe(404);
  });
});

describe("contacter le vendeur", () => {
  it("compte les clics vers WhatsApp sans rien garder de la personne", async () => {
    await emptyShop();
    const id = await newProduct();

    for (const who of [null, ousmane]) {
      expect((await call(clickRoute, who, `/api/products/${id}/whatsapp-click`, { method: "POST" }, { id })).status).toBe(200);
    }

    await expect(sql("select * from public.product_clicks where product_id = $1", [id])).resolves.toEqual([
      { product_id: id, whatsapp: 2 },
    ]);
  });

  it("ouvre une conversation privée qui rappelle le produit", async () => {
    await emptyShop();
    const id = await newProduct({ name: "Huile de palme rouge", categoryId: "6" });
    for (const each of [awa, ousmane]) {
      const pair = await createKeyPair();
      const saved = await call(saveKeyRoute, each, "/api/messaging/key", json({
        key_id: randomUUID(),
        public_key: pair.publicKey,
        wrapped_key: toBase64(randomBytes(154)),
        salt: toBase64(randomBytes(16)),
        iv: toBase64(randomBytes(12)),
        iterations: 600_000,
        replace: false,
      }));
      expect(saved.status).toBe(201);
    }

    const own = await call(startRoute, awa, "/api/conversations", json({ product_id: id }));
    expect(own).toMatchObject({ status: 409, error: { fields: ["messaging.self"] } });
    expect((await call(startRoute, null, "/api/conversations", json({ product_id: id }))).status).toBe(401);
    expect((await call(startRoute, ousmane, "/api/conversations", json({ product_id: randomUUID() }))).status).toBe(404);

    const opened = await call<{ id: string }>(startRoute, ousmane, "/api/conversations", json({ product_id: id }));
    expect(opened.status).toBeLessThan(300);
    const again = await call<{ id: string }>(startRoute, ousmane, "/api/conversations", json({ product_id: id }));
    expect(again.data.id).toBe(opened.data.id);

    request.cookies = ousmane.cookies;
    await expect(readContext(opened.data.id)).resolves.toEqual({
      type: "product",
      id,
      label: "Huile de palme rouge",
      visible: true,
    });
  });
});

describe("modération et fermeture", () => {
  it("un produit signalé puis supprimé disparaît, photos comprises", async () => {
    await emptyShop();
    const id = await newProduct({ name: "Produit interdit" }, [await picture()]);
    const reported = await call(reportRoute, ousmane, "/api/reports", json({ target_type: "product", target_id: id, reason: "spam" }));
    expect(reported.status).toBeLessThan(300);
    const moderator = await person(["moderator"]);
    const actor = { id: moderator.id, status: "active", roles: ["moderator"] } as unknown as CurrentUser;

    const queue = await listReportQueue(actor, "fr");
    expect(queue.items.find((item) => item.targetId === id)?.content).toMatchObject({
      type: "product",
      name: "Produit interdit",
      visible: true,
    });
    await resolveReport(actor, { target_type: "product", target_id: id, action: "removed" }, new Headers());

    await expect(sql("select status from public.products where id = $1", [id])).resolves.toEqual([{ status: "rejected" }]);
    expect(await photoRows(id)).toEqual([]);
    expect(await files(awa.id, id)).toBe(0);
  });

  it("fermer la boutique efface ses produits et leurs photos", async () => {
    await emptyShop();
    const id = await newProduct({}, [await picture()]);
    expect(await files(awa.id, id)).toBe(2);

    const closed = await call(closeRoute, awa, `/api/shops/${shopId}/close`, json({}), { id: shopId });

    expect(closed.status).toBe(200);
    expect(await files(awa.id, id)).toBe(0);
    await expect(
      sql("select 1 from public.products where shop_id = $1 and status <> 'deleted'", [shopId]),
    ).resolves.toHaveLength(0);
  });
});
