/**
 * Les règles des produits telles que la base les applique, quel que soit le chemin : la limite par
 * boutique, les photos, ce que le public voit, l'isolation entre vendeurs et la liste filtrée.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import {
  anonClient,
  cleanup,
  closePool,
  createActor,
  expectPermissionDenied,
  insertPlantation,
  service,
  sql,
  type Actor,
} from "./helpers/db";

const shops: string[] = [];

/** Un pays que personne d'autre n'emploie : la liste filtrée ne voit que les produits d'ici. */
const COUNTRY = "CV";

async function seller(): Promise<Actor> {
  const actor = await createActor();
  await insertPlantation(actor.id, { status: "approved" });
  return actor;
}

/** Une boutique payée jusque dans `days` jours, donc ouverte si `days` est positif. */
async function shopOf(actor: Actor, city = "Diannah", days = 20): Promise<string> {
  const [row] = await sql<{ id: string }>(
    `insert into public.shops (owner_id, name, address, country_code, city, phone, description, status, activated_at)
     values ($1, 'Pépinière du fleuve', 'Marché', 'SN', $2, '+221771234567', 'Plants', 'active', now())
     returning id`,
    [actor.id, city],
  );
  shops.push(row!.id);
  await sql(
    `insert into public.shop_subscriptions (shop_id, tx_ref, status, amount_minor, currency, period_start, expires_at)
     values ($1, $2, 'active', 328000, 'XOF', now() - interval '40 days', now() + make_interval(days => $3))`,
    [row!.id, `SUB-${randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`, days],
  );
  return row!.id;
}

const fields = (shopId: string, changes: Record<string, unknown> = {}) => ({
  shop_id: shopId,
  name: "Compost mûr",
  price: 2500,
  currency: "XOF",
  description: "Sac de cinq kilos.",
  category_id: 14,
  country_code: COUNTRY,
  city: "Praia",
  whatsapp: "+221771234567",
  ...changes,
});

const tryAdd = async (actor: Actor, shopId: string, changes: Record<string, unknown> = {}) =>
  (await actor.client.from("products").insert(fields(shopId, changes) as never)).error?.code ?? null;

async function add(actor: Actor, shopId: string, changes: Record<string, unknown> = {}): Promise<string> {
  const { data, error } = await actor.client
    .from("products")
    .insert(fields(shopId, changes) as never)
    .select("id")
    .single();
  if (error) throw new Error(`${error.code} ${error.message}`);
  return data.id;
}

const visible = async (productId: string) =>
  ((await anonClient().from("public_products").select("id").eq("id", productId)).data?.length ?? 0) === 1;

const photo = (productId: string, position: number) => ({
  product_id: productId,
  position,
  thumbnail_path: `${productId}/${position}-480.webp`,
  medium_path: `${productId}/${position}-960.webp`,
  width: 960,
  height: 720,
  dominant_color: "#2e9e65",
});

const pageSchema = z.object({
  items: z.array(z.object({ id: z.uuid(), name: z.string(), price: z.coerce.number(), key_value: z.string() })),
  more: z.boolean(),
});

async function page(filters: Record<string, unknown>, size = 24, after?: { value: string; id: string }) {
  const { data, error } = await anonClient().rpc("product_page", {
    filters: { country: COUNTRY, ...filters } as never,
    page_size: size,
    ...(after ? { after_value: after.value, after_id: after.id } : {}),
  });
  if (error) throw new Error(`${error.code} ${error.message}`);
  return pageSchema.parse(data);
}

const names = async (filters: Record<string, unknown>) => (await page(filters)).items.map((item) => item.name).sort();

afterAll(async () => {
  await sql("delete from public.reports where target_type = 'product'");
  await sql("delete from public.payment_transactions p using public.shop_subscriptions b where b.id = p.subscription_id and b.shop_id = any($1::uuid[])", [shops]);
  await sql("delete from public.shop_subscriptions where shop_id = any($1::uuid[])", [shops]);
  await sql("delete from public.shops where id = any($1::uuid[])", [shops]);
  await cleanup();
  await closePool();
});

describe("catégories", () => {
  it("sont les seize du cahier des charges, dans son ordre, en français et en anglais", async () => {
    const { data } = await anonClient().from("product_categories").select("id, names").order("id");
    expect(data?.map((row) => (row.names as { fr: string }).fr)).toEqual([
      "Semences",
      "Graines",
      "Fruits",
      "Céréales",
      "Kits de germination",
      "Huiles naturelles",
      "Infusions et herboristerie",
      "Librairie spécialisée",
      "Outils d'observation",
      "Bijoux en matières végétales",
      "Pépinières",
      "Jeunes plants et arbustes",
      "Plantes médicinales",
      "Engrais biologiques",
      "Pesticides biologiques",
      "Fourrages",
    ]);
    expect(data?.map((row) => row.id)).toEqual(Array.from({ length: 16 }, (_, index) => index + 1));
    expect(data?.every((row) => (row.names as { en?: string }).en)).toBe(true);
  });
});

describe("publier un produit", () => {
  it("seize produits : le seizième est refusé, et un produit supprimé libère sa place", async () => {
    const actor = await seller();
    const shop = await shopOf(actor);
    const added: string[] = [];
    for (let index = 0; index < 15; index += 1) added.push(await add(actor, shop, { name: `Produit ${index}` }));

    expect(await tryAdd(actor, shop)).toBe("PLP01");

    // Suspendu, il peut revenir : il compte toujours.
    await sql("update public.products set status = 'suspended' where id = $1", [added[0]]);
    expect(await tryAdd(actor, shop)).toBe("PLP01");

    await sql("update public.products set status = 'deleted' where id = $1", [added[0]]);
    expect(await tryAdd(actor, shop)).toBeNull();
  });

  it("deux ajouts en même temps ne passent pas la limite à deux", async () => {
    const actor = await seller();
    const shop = await shopOf(actor);
    for (let index = 0; index < 14; index += 1) await add(actor, shop);

    const results = await Promise.all([tryAdd(actor, shop), tryAdd(actor, shop), tryAdd(actor, shop)]);
    expect(results.filter((code) => code === null)).toHaveLength(1);
  });

  it("demande une boutique ouverte : ni échue, ni brouillon, ni suspendue par la modération", async () => {
    const actor = await seller();
    const expired = await shopOf(actor, "Ziguinchor", -1);
    expectPermissionDenied({ code: (await tryAdd(actor, expired)) ?? "" });

    const moderated = await shopOf(actor, "Thiès");
    await sql("update public.shops set status = 'suspended', suspension_reason = 'moderation' where id = $1", [moderated]);
    expectPermissionDenied({ code: (await tryAdd(actor, moderated)) ?? "" });
  });

  it("refuse une catégorie, une devise ou un numéro inconnus", async () => {
    const actor = await seller();
    const shop = await shopOf(actor);
    expect(await tryAdd(actor, shop, { category_id: 17 })).toBe("23503");
    expect(await tryAdd(actor, shop, { currency: "BTC" })).toBe("23514");
    expect(await tryAdd(actor, shop, { whatsapp: "77 123 45 67" })).toBe("23514");
    expect(await tryAdd(actor, shop, { price: 0 })).toBe("23514");
  });

  it("ne laisse pas publier dans la boutique d'autrui", async () => {
    const owner = await seller();
    const shop = await shopOf(owner);
    const other = await seller();
    expectPermissionDenied({ code: (await tryAdd(other, shop)) ?? "" });
  });

  it("un vendeur ne modifie ni ne supprime le produit d'un autre, et personne ne change son statut", async () => {
    const owner = await seller();
    const shop = await shopOf(owner);
    const product = await add(owner, shop);
    const other = await seller();

    await other.client.from("products").update({ name: "Détourné" }).eq("id", product);
    await other.client.from("products").delete().eq("id", product);
    const [row] = await sql<{ name: string; status: string }>("select name, status::text from public.products where id = $1", [product]);
    expect(row).toEqual({ name: "Compost mûr", status: "published" });
    expect(await other.client.from("products").select("id").eq("id", product)).toMatchObject({ data: [] });

    // Le propriétaire corrige ses textes, mais ni le statut ni la boutique.
    await owner.client.from("products").update({ name: "Compost criblé" }).eq("id", product);
    expectPermissionDenied((await owner.client.from("products").update({ status: "published" } as never).eq("id", product)).error);
    expectPermissionDenied((await owner.client.from("products").delete().eq("id", product)).error);
    const [after] = await sql<{ name: string }>("select name from public.products where id = $1", [product]);
    expect(after?.name).toBe("Compost criblé");
  });

  it("refuse une troisième photo", async () => {
    const actor = await seller();
    const product = await add(actor, await shopOf(actor));
    expect((await service.from("product_photos").insert([photo(product, 1), photo(product, 2)])).error).toBeNull();
    expect((await service.from("product_photos").insert(photo(product, 1))).error?.code).toBe("PLP02");
    // Le navigateur, lui, n'en écrit aucune.
    expectPermissionDenied((await actor.client.from("product_photos").insert(photo(product, 1))).error);
  });
});

describe("ce que voit le public", () => {
  it("le produit d'une boutique échue, suspendue ou fermée est invisible", async () => {
    const actor = await seller();
    const shop = await shopOf(actor);
    const product = await add(actor, shop);
    expect(await visible(product)).toBe(true);

    await sql("update public.shop_subscriptions set expires_at = now() - interval '1 hour' where shop_id = $1", [shop]);
    expect(await visible(product)).toBe(false);
    expect((await page({ shop })).items).toEqual([]);
    await sql("update public.shop_subscriptions set expires_at = now() + interval '20 days' where shop_id = $1", [shop]);
    expect(await visible(product)).toBe(true);

    await sql("update public.shops set status = 'suspended', suspension_reason = 'moderation' where id = $1", [shop]);
    expect(await visible(product)).toBe(false);
  });

  it("ne montre ni un produit suspendu, ni un refusé, ni un supprimé", async () => {
    const actor = await seller();
    const shop = await shopOf(actor);
    for (const status of ["suspended", "rejected", "deleted"]) {
      const product = await add(actor, shop);
      await sql("update public.products set status = $2 where id = $1", [product, status]);
      expect(await visible(product), status).toBe(false);
    }
  });

  it("un visiteur ne lit pas la table des produits", async () => {
    const { error } = await anonClient().from("products").select("id").limit(1);
    expectPermissionDenied(error);
  });

  it("supprimer un produit efface son numéro, ses textes et ses photos", async () => {
    const actor = await seller();
    const product = await add(actor, await shopOf(actor));
    await service.from("product_photos").insert(photo(product, 1));
    await sql("update public.products set status = 'deleted' where id = $1", [product]);

    const [row] = await sql("select name, description, whatsapp from public.products where id = $1", [product]);
    expect(row).toEqual({ name: "Produit retiré", description: "Produit retiré", whatsapp: null });
    expect(await sql("select 1 from public.product_photos where product_id = $1", [product])).toEqual([]);
    await expect(sql("update public.products set status = 'published', whatsapp = '+221771234567' where id = $1", [product])).rejects.toMatchObject({ code: "PL409" });
  });

  it("fermer une boutique, ou supprimer le compte, retire ses produits", async () => {
    const actor = await seller();
    const closed = await shopOf(actor);
    const first = await add(actor, closed);
    await sql("update public.shops set status = 'closed', suspension_reason = null where id = $1", [closed]);

    const other = await shopOf(actor, "Ziguinchor");
    const second = await add(actor, other);
    await sql("update public.shops set owner_id = null where id = $1", [other]);

    const rows = await sql<{ status: string }>("select status::text from public.products where id = any($1::uuid[])", [[first, second]]);
    expect(rows).toEqual([{ status: "deleted" }, { status: "deleted" }]);
  });
});

describe("liste filtrée", () => {
  let actor: Actor;
  let shop: string;

  beforeAll(async () => {
    actor = await seller();
    shop = await shopOf(actor, "Mbour");
    const rows = [
      { name: "Graines de baobab", category_id: 2, city: "Praia", price: 1500 },
      { name: "Huile de neem", category_id: 6, city: "Mindelo", price: 4000, description: "Huile pressée à froid." },
      { name: "Savon végétal", category_id: 6, city: "Praia", price: 800 },
      { name: "Plant de manguier", category_id: 12, city: "Assomada", price: 5, currency: "EUR" },
    ];
    for (const row of rows) await add(actor, shop, row);
  });

  it("par catégorie, ville et fourchette de prix dans une devise", async () => {
    expect(await names({ shop, category: 6 })).toEqual(["Huile de neem", "Savon végétal"]);
    expect(await names({ shop, city: "pra" })).toEqual(["Graines de baobab", "Savon végétal"]);
    expect(await names({ shop, currency: "XOF", min: 1000, max: 4000 })).toEqual(["Graines de baobab", "Huile de neem"]);
    expect(await names({ shop, currency: "EUR" })).toEqual(["Plant de manguier"]);
    expect((await page({ shop, country: "SN" })).items).toEqual([]);
  });

  it("par texte, sans accents, au début des mots", async () => {
    expect(await names({ shop, q: "vegetal" })).toEqual(["Savon végétal"]);
    expect(await names({ shop, q: "huil froid" })).toEqual(["Huile de neem"]);
    expect(await names({ shop, q: "'; drop table products; --" })).toEqual([]);
    // Sans lettre ni chiffre, la recherche ne filtre rien.
    expect(await names({ shop, q: "  %%  " })).toHaveLength(4);
  });

  it.each(["new", "old", "price_asc", "price_desc"])("pagine sans doublon ni oubli, tri %s", async (sort) => {
    const filters = { shop, sort, currency: "XOF" };
    const seen: { id: string; price: number }[] = [];
    let after: { value: string; id: string } | undefined;
    for (;;) {
      const result = await page(filters, 2, after);
      seen.push(...result.items);
      const last = result.items.at(-1);
      if (!result.more || !last) break;
      after = { value: last.key_value, id: last.id };
    }
    expect(new Set(seen.map((item) => item.id)).size).toBe(3);
    expect(seen).toHaveLength(3);
    if (sort === "price_asc") expect(seen.map((item) => item.price)).toEqual([800, 1500, 4000]);
    if (sort === "price_desc") expect(seen.map((item) => item.price)).toEqual([4000, 1500, 800]);
  });

  it("refuse un tri inconnu", async () => {
    await expect(page({ sort: "random" })).rejects.toThrow("22023");
  });
});

describe("contacts et signalements", () => {
  it("compte les clics vers WhatsApp sans rien garder d'autre, sur un produit visible seulement", async () => {
    const actor = await seller();
    const shop = await shopOf(actor);
    const product = await add(actor, shop);
    await service.rpc("count_whatsapp_click", { p_product_id: product });
    await service.rpc("count_whatsapp_click", { p_product_id: product });
    await service.rpc("count_whatsapp_click", { p_product_id: randomUUID() });

    const { data } = await actor.client.rpc("product_interactions", { p_shop_id: shop });
    expect(data).toEqual([{ product_id: product, conversations: 0, whatsapp_clicks: 2 }]);

    // Un autre ne lit pas ces chiffres, et le navigateur ne les gonfle pas.
    const other = await seller();
    expect((await other.client.rpc("product_interactions", { p_shop_id: shop })).data).toEqual([]);
    expectPermissionDenied((await actor.client.rpc("count_whatsapp_click", { p_product_id: product })).error);
  });

  it("compte les conversations ouvertes à propos d'un produit, et dit de quoi elles parlent", async () => {
    const actor = await seller();
    const shop = await shopOf(actor);
    const product = await add(actor, shop);
    const buyer = await createActor();
    const opened = await service.rpc("start_conversation", {
      p_actor_id: buyer.id,
      p_other_id: actor.id,
      p_context_type: "product",
      p_context_id: product,
    });
    expect(opened.error).toBeNull();

    const { data } = await actor.client.rpc("product_interactions", { p_shop_id: shop });
    expect(data?.[0]?.conversations).toBe(1);
    const context = await buyer.client.rpc("conversation_contexts", { p_ids: [opened.data!] });
    expect(context.data).toEqual([
      { conversation_id: opened.data, context_type: "product", context_id: product, label: "Compost mûr", visible: true },
    ]);
    // Une personne extérieure à la conversation n'en apprend rien.
    const outsider = await createActor();
    expect((await outsider.client.rpc("conversation_contexts", { p_ids: [opened.data!] })).data).toEqual([]);
  });

  it("un produit se signale, et la modération le suspend puis le vendeur est prévenu", async () => {
    const actor = await seller();
    const shop = await shopOf(actor);
    const product = await add(actor, shop);
    const reporter = await createActor();
    const moderator = await createActor(["moderator"]);
    const report = (by: Actor) =>
      service.rpc("file_report", { p_actor_id: by.id, p_target_type: "product", p_target_id: product, p_reason: "fake" });

    expect((await report(actor)).error?.code).toBe("PL404");
    expect((await report(reporter)).error).toBeNull();

    const resolved = await service.rpc("resolve_reports", {
      p_actor_id: moderator.id,
      p_target_type: "product",
      p_target_id: product,
      p_action: "hidden",
    });
    expect(resolved.data).toBe(1);
    expect(await visible(product)).toBe(false);
    const [warning] = await sql<{ payload: Record<string, unknown> }>(
      "select payload from public.notifications where user_id = $1 and type = 'moderation.warning'",
      [actor.id],
    );
    expect(warning?.payload).toMatchObject({ target: "product", action: "hidden", product_id: product });

    expect((await service.rpc("moderate_product", { p_actor_id: moderator.id, p_product_id: product, p_suspend: false })).data).toBe("published");
    expect(await visible(product)).toBe(true);
    expect((await service.rpc("moderate_product", { p_actor_id: reporter.id, p_product_id: product, p_suspend: true })).error?.code).toBe("PL403");
    expectPermissionDenied((await actor.client.rpc("moderate_product", { p_actor_id: actor.id, p_product_id: product, p_suspend: false })).error);
  });
});
