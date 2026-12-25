/**
 * Les boutiques de bout en bout : les vraies routes, la vraie base, le vrai stockage et un faux
 * serveur SasPay. Seuls le service d'e-mail et les cookies de Next.js sont simulés.
 */
import { randomUUID } from "node:crypto";

import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { GET as cronRoute } from "@/app/api/cron/subscriptions/route";
import { POST as closeRoute } from "@/app/api/shops/[id]/close/route";
import { PATCH as updateRoute } from "@/app/api/shops/[id]/route";
import { GET as stateRoute, POST as payRoute } from "@/app/api/shops/[id]/subscription/route";
import { POST as createRoute } from "@/app/api/shops/route";
import { POST as webhookRoute } from "@/app/api/webhooks/saspay/route";
import { processLogo } from "@/lib/images/process";
import { storeLogo } from "@/services/shops/logo";

import { anonClient, cleanup, closePool, createActor, insertPlantation, sql, type Actor } from "../db/helpers/db";
import { sessionOf, type Cookie } from "../db/helpers/session";
import { startFakeSaspay, webhookBody, webhookHeaders, type FakeSaspay, type FakeTransaction } from "../../helpers/fake-saspay";

const request = vi.hoisted(() => ({ cookies: [] as { name: string; value: string }[] }));
const mails = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; text: string }[], failing: false }));
const revalidated = vi.hoisted(() => [] as string[]);

vi.mock("next/cache", () => ({
  revalidateTag: (tag: string) => void revalidated.push(tag),
  unstable_cache: <T,>(read: T) => read,
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => request.cookies, set: () => {} }) }));
vi.mock("@/lib/email", () => ({
  getEmailProvider: () => ({
    send: async (mail: { to: string; subject: string; text: string }) => {
      if (mails.failing) throw new Error("envoi refusé");
      mails.sent.push(mail);
    },
  }),
}));

const origin = "http://localhost:3000";
const secret = "secret-de-webhook-des-essais";
const apiKey = "sk_test_integration";
const cronSecret = "secret-de-tache-planifiee-des-essais";
const config = inject("supabase");

type Person = Actor & { cookies: Cookie[] };

let saspay: FakeSaspay;
let awa: Person;
let ousmane: Person;
const owners: string[] = [];

function environment() {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.apiUrl);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", config.anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", config.serviceRoleKey);
  vi.stubEnv("IP_HASH_SALT", "sel-des-tests-d-integration");
  vi.stubEnv("SASPAY_SECRET_KEY", apiKey);
  vi.stubEnv("SASPAY_WEBHOOK_SECRET", secret);
  vi.stubEnv("SASPAY_API_URL", saspay.apiUrl);
  vi.stubEnv("CRON_SECRET", cronSecret);
}

async function person(withTree = true): Promise<Person> {
  const actor = await createActor();
  owners.push(actor.id);
  if (withTree) await insertPlantation(actor.id, { status: "approved" });
  return { ...actor, cookies: await sessionOf(actor) };
}

beforeAll(async () => {
  saspay = await startFakeSaspay({ apiKey });
  environment();
  [awa, ousmane] = await Promise.all([person(), person()]);
});

beforeEach(async () => {
  environment();
  mails.sent.length = 0;
  mails.failing = false;
  revalidated.length = 0;
  saspay.state.down = false;
  request.cookies = [];
  await sql("delete from public.rate_limits");
});

afterAll(async () => {
  // Les comptes ferment leurs boutiques en partant : on les retrouve par leur propriétaire avant.
  const shops = await sql<{ id: string }>("select id from public.shops where owner_id = any($1::uuid[])", [owners]);
  const ids = shops.map((shop) => shop.id);
  await sql("delete from public.payment_transactions p using public.shop_subscriptions b where b.id = p.subscription_id and b.shop_id = any($1::uuid[])", [ids]);
  await sql("delete from public.shop_subscriptions where shop_id = any($1::uuid[])", [ids]);
  await sql("delete from public.shops where id = any($1::uuid[])", [ids]);
  await cleanup();
  await closePool();
  await saspay.close();
});

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
type Answer<T> = { status: number; data: T; error?: { code: string; fields?: string[] } };

async function call<T>(handler: unknown, url: string, init: RequestInit = {}, params: Record<string, string> = {}): Promise<Answer<T>> {
  const response = await (handler as Handler)(new Request(`${origin}${url}`, init), { params: Promise.resolve(params) });
  const body = (await response.json()) as { data: T; error?: { code: string; fields?: string[] } };
  return { status: response.status, data: body.data, error: body.error };
}

const sameSite = { origin, host: "localhost:3000" };

const values = (changes: Record<string, unknown> = {}) => ({
  name: "Pépinière du fleuve",
  description: "Jeunes plants et compost.",
  countryCode: "SN",
  city: `Ville ${randomUUID().slice(0, 8)}`,
  address: "Près du marché",
  dialCode: "+221",
  phone: "77 123 45 67",
  ...changes,
});

const picture = () =>
  sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 30, g: 130, b: 50 } } })
    .jpeg()
    .toBuffer();

function form(data: object, logo?: Uint8Array, type = "image/jpeg") {
  const body = new FormData();
  body.set("data", JSON.stringify(data));
  if (logo) body.set("logo", new File([new Uint8Array(logo)], "logo.jpg", { type }));
  return body;
}

function create(as: Person | null, data: object, logo?: Uint8Array, type?: string) {
  request.cookies = as?.cookies ?? [];
  return call<{ id: string }>(createRoute, "/api/shops", { method: "POST", headers: sameSite, body: form(data, logo, type) });
}

async function newShop(as: Person, changes: Record<string, unknown> = {}) {
  const answer = await create(as, values(changes));
  expect(answer.status).toBe(201);
  return answer.data.id;
}

function update(as: Person, id: string, data: object, logo?: Uint8Array) {
  request.cookies = as.cookies;
  return call(updateRoute, `/api/shops/${id}`, { method: "PATCH", headers: sameSite, body: form(data, logo) }, { id });
}

const json = (body: object) => ({ method: "POST", headers: { ...sameSite, "content-type": "application/json" }, body: JSON.stringify(body) });

function pay(as: Person | null, id: string) {
  request.cookies = as?.cookies ?? [];
  return call<{ checkoutUrl: string }>(payRoute, `/api/shops/${id}/subscription`, json({ locale: "fr" }), { id });
}

function close(as: Person, id: string) {
  request.cookies = as.cookies;
  return call(closeRoute, `/api/shops/${id}/close`, json({}), { id });
}

function state(as: Person, id: string, ref: string) {
  request.cookies = as.cookies;
  return call<{ status: string }>(stateRoute, `/api/shops/${id}/subscription?ref=${ref}`, {}, { id });
}

/** Ouvre un paiement et rend ce que le faux SasPay en sait. */
async function opened(as: Person, id: string) {
  expect((await pay(as, id)).status).toBe(201);
  const session = saspay.lastSession()!;
  return { session, ref: new URL(session.returnUrl).searchParams.get("paiement")! };
}

const webhook = (transaction: FakeTransaction) => {
  const body = webhookBody(transaction);
  request.cookies = [];
  return call(webhookRoute, "/api/webhooks/saspay", { method: "POST", headers: webhookHeaders(body, secret), body });
};

const cron = (authorization?: string) =>
  call<{ suspended: number; sent: number; failed: number }>(cronRoute, "/api/cron/subscriptions", {
    headers: authorization ? { authorization } : {},
  });

const shopRow = async (id: string) =>
  (await sql<{ name: string; status: string; phone: string; logo_path: string | null }>(
    "select name, status::text, phone, logo_path from public.shops where id = $1",
    [id],
  ))[0]!;

const logos = async (ownerId: string) =>
  (await sql<{ name: string }>("select name from storage.objects where bucket_id = 'shop-logos' and starts_with(name, $1)", [`${ownerId}/`]))
    .map((row) => row.name);

const actions = async (id: string) =>
  (await sql<{ action: string }>("select action from public.audit_logs where entity_id = $1 order by id", [id])).map((row) => row.action);

const visible = async (id: string) =>
  ((await anonClient().from("public_shops").select("id").eq("id", id)).data?.length ?? 0) === 1;

describe("ouvrir une boutique", () => {
  it("enregistre le numéro au format international et le logo en WebP carré", async () => {
    const answer = await create(awa, values(), await picture());

    expect(answer.status).toBe(201);
    const shop = await shopRow(answer.data.id);
    expect(shop).toMatchObject({ status: "draft", phone: "+221771234567" });
    expect(await logos(awa.id)).toEqual([shop.logo_path]);
    const file = await fetch(`${config.apiUrl}/storage/v1/object/public/shop-logos/${shop.logo_path}`);
    const image = await sharp(Buffer.from(await file.arrayBuffer())).metadata();
    expect(image).toMatchObject({ format: "webp", width: 512, height: 512 });
    expect(await actions(answer.data.id)).toEqual(["shop.created"]);
  });

  it("demande une session", async () => {
    expect((await create(null, values())).status).toBe(401);
  });

  it("demande un arbre approuvé", async () => {
    const newcomer = await person(false);
    const answer = await create(newcomer, values());
    expect(answer).toMatchObject({ status: 403, error: { code: "TREE_REQUIRED" } });
  });

  it("refuse un numéro qui n'existe pas, et un logo qui n'est pas une image, sans rien créer", async () => {
    const count = () => sql("select 1 from public.shops where owner_id = $1", [ousmane.id]).then((rows) => rows.length);
    const before = await count();

    expect(await create(ousmane, values({ phone: "12 34" }))).toMatchObject({ status: 400, error: { fields: ["body.phone"] } });
    const bad = await create(ousmane, values(), new TextEncoder().encode("<svg/>"));
    expect(bad.status).toBeGreaterThanOrEqual(400);
    expect(bad.status).toBeLessThan(500);
    expect(await count()).toBe(before);
  });

  it("refuse une seconde boutique dans la même ville", async () => {
    await newShop(awa, { city: "Kafountine" });
    expect(await create(awa, values({ city: "kafountine" }))).toMatchObject({
      status: 409,
      error: { code: "SHOP_LOCALITY_TAKEN" },
    });
  });

  it("se corrige par son propriétaire seul, et remplace son logo", async () => {
    const id = await newShop(awa);
    const data = values({ name: "Nouveau nom", phone: "76 000 00 00" });

    expect((await update(ousmane, id, data)).status).toBe(404);
    expect((await update(awa, id, data, await picture())).status).toBe(200);
    const first = (await shopRow(id)).logo_path!;
    expect((await update(awa, id, data, await picture())).status).toBe(200);
    const shop = await shopRow(id);
    expect(shop).toMatchObject({ name: "Nouveau nom", phone: "+221760000000" });
    expect(shop.logo_path).not.toBe(first);
    expect(await logos(awa.id)).not.toContain(first);
    expect(revalidated).toContain("shops");
  });
});

describe("payer un mois", () => {
  it("demande à SasPay le prix décidé par le serveur, puis ouvre la boutique au webhook", async () => {
    const seller = await person();
    const id = await newShop(seller);
    const { session, ref } = await opened(seller, id);

    expect(session.request).toMatchObject({ amount: "3280.00", currency: "XOF", metadata: { tx_ref: ref } });
    expect(session.description).toContain(ref);
    expect(new URL(session.returnUrl).pathname).toBe(`/fr/dashboard/boutiques/${id}`);
    expect(ref).toMatch(/^SUB-[A-Z0-9]{16}$/);
    expect(await visible(id)).toBe(false);

    expect((await webhook(saspay.pay(session.id))).status).toBe(200);

    expect(await visible(id)).toBe(true);
    expect((await state(seller, id, ref)).data).toMatchObject({ status: "active" });
    const [subscription] = await sql<{ id: string }>("select id from public.shop_subscriptions where tx_ref = $1", [ref]);
    expect(await actions(subscription!.id)).toEqual(["subscription.created", "subscription.succeeded"]);
    expect(revalidated).toContain("shops");
  });

  it("interroge SasPay au retour quand le webhook s'est perdu", async () => {
    const seller = await person();
    const id = await newShop(seller);
    const { session, ref } = await opened(seller, id);
    expect((await state(seller, id, ref)).data.status).toBe("pending");

    saspay.pay(session.id);
    await sql("delete from public.rate_limits");
    await sql("update public.payment_transactions set checked_at = null where tx_ref = $1", [ref]).catch(() => undefined);
    await vi.waitFor(async () => expect((await state(seller, id, ref)).data.status).toBe("active"), {
      timeout: 15_000,
      interval: 1_000,
    });
  });

  it("accepte le montant converti en dollars par la page de paiement", async () => {
    const seller = await person();
    const id = await newShop(seller);
    const { session } = await opened(seller, id);

    await webhook(saspay.pay(session.id, { currency: "USD", requested_amount: "5.77", network_code: "card" }));

    expect(await visible(id)).toBe(true);
  });

  it("met de côté un montant différent, prévient l'équipe et le dit au vendeur", async () => {
    const seller = await person();
    const id = await newShop(seller);
    const { session, ref } = await opened(seller, id);

    await webhook(saspay.pay(session.id, { requested_amount: "100.00" }));

    expect(await visible(id)).toBe(false);
    expect(mails.sent.map((mail) => mail.subject)).toEqual([`[Boutiques] Paiement à vérifier : ${ref}`]);
    expect((await state(seller, id, ref)).data.status).toBe("review");
  });

  it("ne montre le suivi qu'à son propriétaire", async () => {
    const seller = await person();
    const id = await newShop(seller);
    const { ref } = await opened(seller, id);

    expect((await state(ousmane, id, ref)).status).toBe(404);
    expect((await pay(ousmane, id)).status).toBe(404);
    expect((await pay(null, id)).status).toBe(401);
  });

  it("abandonne l'abonnement si SasPay ne répond pas", async () => {
    const seller = await person();
    const id = await newShop(seller);
    saspay.state.down = true;

    expect((await pay(seller, id)).status).toBeGreaterThanOrEqual(500);
    const rows = await sql<{ status: string }>("select status::text from public.shop_subscriptions where shop_id = $1", [id]);
    expect(rows).toEqual([{ status: "cancelled" }]);
  });

  it("reste fermé tant que SasPay n'est pas configuré", async () => {
    const seller = await person();
    const id = await newShop(seller);
    vi.stubEnv("SASPAY_SECRET_KEY", "");

    expect((await pay(seller, id)).status).toBe(503);
  });
});

describe("fermer une boutique", () => {
  it("la retire du public pour de bon", async () => {
    const seller = await person();
    const id = await newShop(seller);
    const { session } = await opened(seller, id);
    await webhook(saspay.pay(session.id));

    expect((await close(ousmane, id)).status).toBe(404);
    expect((await close(seller, id)).status).toBe(200);

    expect(await visible(id)).toBe(false);
    expect((await shopRow(id)).status).toBe("closed");
    expect((await close(seller, id)).status).toBe(404);
    expect((await pay(seller, id)).status).toBe(403);
    expect(await actions(id)).toContain("shop.closed");
  });

  /** Une boutique neuve, avec son logo déposé par la vraie route. */
  async function withLogo() {
    const seller = await person();
    const answer = await create(seller, values(), await picture());
    expect(answer.status).toBe(201);
    const path = (await shopRow(answer.data.id)).logo_path!;
    expect(await logos(seller.id)).toEqual([path]);
    return { seller, id: answer.data.id, path };
  }

  it("efface le fichier de son logo, qui ne resservira pas", async () => {
    const { seller, id, path } = await withLogo();

    expect((await close(seller, id)).status).toBe(200);

    expect((await shopRow(id)).logo_path).toBeNull();
    expect(await logos(seller.id)).toEqual([]);
    const file = await fetch(`${config.apiUrl}/storage/v1/object/public/shop-logos/${path}?apres=fermeture`);
    expect(file.ok).toBe(false);
  });

  it("ne garde pas un logo arrivé pendant la fermeture", async () => {
    const { seller, id } = await withLogo();
    expect((await close(seller, id)).status).toBe(200);

    // Une correction partie avant la fermeture, dont le logo arrive après.
    await expect(storeLogo(seller.id, id, await processLogo(await picture()))).rejects.toMatchObject({ code: "NOT_FOUND" });

    expect((await shopRow(id)).logo_path).toBeNull();
    expect(await logos(seller.id)).toEqual([]);
  });

  it("laisse son logo à une boutique suspendue par la modération, qui ne se ferme pas", async () => {
    const { seller, id, path } = await withLogo();
    await sql("update public.shops set status = 'suspended', suspension_reason = 'moderation' where id = $1", [id]);

    expect((await close(seller, id)).status).toBe(404);

    expect((await shopRow(id)).logo_path).toBe(path);
    expect(await logos(seller.id)).toEqual([path]);
  });
});

describe("la tâche du jour", () => {
  it("n'obéit qu'à son secret", async () => {
    for (const authorization of [undefined, "Bearer faux", cronSecret]) {
      expect((await cron(authorization)).status, String(authorization)).toBe(401);
    }
    vi.stubEnv("CRON_SECRET", "");
    expect((await cron("Bearer ")).status).toBe(401);
  });

  it("rappelle une seule fois, et réessaie un envoi manqué", async () => {
    const seller = await person();
    const id = await newShop(seller, { name: "Rappel" });
    const { session } = await opened(seller, id);
    await webhook(saspay.pay(session.id));
    await sql("update public.shop_subscriptions set expires_at = now() + interval '5 days' where shop_id = $1", [id]);
    const mine = () => mails.sent.filter((mail) => mail.to === seller.email);

    mails.failing = true;
    expect((await cron(`Bearer ${cronSecret}`)).data.failed).toBeGreaterThanOrEqual(1);
    mails.failing = false;
    await cron(`Bearer ${cronSecret}`);
    await cron(`Bearer ${cronSecret}`);

    expect(mine()).toHaveLength(1);
    expect(mine()[0]!.subject).toContain("Rappel");
    expect(mine()[0]!.text).toContain(`${origin}/fr/dashboard/boutiques/${id}`);
    expect(mine()[0]!.text).toContain("rien n’est prélevé automatiquement");
  });

  it("suspend les boutiques échues", async () => {
    const seller = await person();
    const id = await newShop(seller);
    const { session } = await opened(seller, id);
    await webhook(saspay.pay(session.id));
    await sql("update public.shop_subscriptions set period_start = now() - interval '40 days', expires_at = now() - interval '1 hour' where shop_id = $1", [id]);

    const answer = await cron(`Bearer ${cronSecret}`);

    expect(answer.data.suspended).toBeGreaterThanOrEqual(1);
    expect((await shopRow(id)).status).toBe("suspended");
  });
});
