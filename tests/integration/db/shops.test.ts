/**
 * Les règles des boutiques telles que la base les applique, quel que soit le chemin : qui peut en
 * ouvrir une, combien, ce que le public voit, et ce qu'un paiement confirmé accorde.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { addMonth } from "@/lib/shops/period";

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

const PRICE = 328_000;
const shops: string[] = [];

async function seller(): Promise<Actor> {
  const actor = await createActor();
  await insertPlantation(actor.id, { status: "approved" });
  return actor;
}

const fields = (city = "Diannah") => ({
  name: "Pépinière du fleuve",
  address: "Près du marché",
  country_code: "SN",
  city,
  phone: "+221771234567",
  description: "Jeunes plants et compost.",
});

async function open(actor: Actor, city?: string): Promise<string> {
  const { data, error } = await actor.client
    .from("shops")
    .insert({ owner_id: actor.id, ...fields(city) })
    .select("id")
    .single();
  if (error) throw new Error(`${error.code} ${error.message}`);
  shops.push(data.id);
  return data.id;
}

const tryOpen = async (actor: Actor, city?: string) =>
  (await actor.client.from("shops").insert({ owner_id: actor.id, ...fields(city) })).error?.code ?? null;

/** Un abonnement en attente avec sa transaction, comme le serveur les ouvre. */
async function pending(shopId: string) {
  const txRef = `SUB-${randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`;
  const [row] = await sql<{ id: string }>(
    "insert into public.shop_subscriptions (shop_id, tx_ref, amount_minor, currency) values ($1, $2, $3, 'XOF') returning id",
    [shopId, txRef, PRICE],
  );
  await sql(
    "insert into public.payment_transactions (kind, subscription_id, tx_ref, expected_amount_minor, currency) values ('subscription', $1, $2, $3, 'XOF')",
    [row!.id, txRef, PRICE],
  );
  return { id: row!.id, txRef };
}

async function settle(
  txRef: string,
  changes: Partial<{ status: string; amount: number; currency: string; converted: boolean; transaction: string }> = {},
) {
  const { data, error } = await service.rpc("settle_subscription", {
    p_tx_ref: txRef,
    p_transaction_id: changes.transaction ?? `tx-${txRef}`,
    p_status: changes.status ?? "SUCCESS",
    p_amount_minor: changes.amount ?? PRICE,
    p_currency: changes.currency ?? "XOF",
    p_method: "mobile_money",
    p_payload: {},
    p_converted: changes.converted ?? false,
  });
  if (error) throw new Error(error.message);
  return data;
}

async function paid(shopId: string) {
  const subscription = await pending(shopId);
  expect(await settle(subscription.txRef)).toBe("succeeded");
  return subscription;
}

const stateOf = async (shopId: string) =>
  (
    await sql<{ status: string; reason: string | null }>(
      "select status::text, suspension_reason::text as reason from public.shops where id = $1",
      [shopId],
    )
  )[0];

const visible = async (shopId: string) =>
  ((await anonClient().from("public_shops").select("id").eq("id", shopId)).data?.length ?? 0) === 1;

const isSeller = async (userId: string) =>
  (await sql("select 1 from public.user_roles where user_id = $1 and role = 'seller'", [userId])).length === 1;

/** Avance le temps d'une boutique : ses périodes se terminent dans `hours` heures. */
const endsIn = (shopId: string, hours: number) =>
  sql(
    `update public.shop_subscriptions
        set period_start = now() - interval '40 days', expires_at = now() + make_interval(hours => $2)
      where shop_id = $1 and status = 'active'`,
    [shopId, hours],
  );

const reminders = async (shopId: string) => {
  const { data, error } = await service.rpc("due_subscription_reminders", { p_limit: 500 });
  if (error) throw new Error(error.message);
  return data.filter((row) => row.shop_id === shopId).map((row) => row.kind);
};

beforeEach(async () => {
  await sql("delete from public.rate_limits");
});

afterAll(async () => {
  await sql("delete from public.payment_transactions p using public.shop_subscriptions b where b.id = p.subscription_id and b.shop_id = any($1::uuid[])", [shops]);
  await sql("delete from public.shop_subscriptions where shop_id = any($1::uuid[])", [shops]);
  await sql("delete from public.shops where id = any($1::uuid[])", [shops]);
  await cleanup();
  await closePool();
});

describe("ouvrir une boutique", () => {
  it("demande au moins un arbre approuvé", async () => {
    const actor = await createActor();
    await insertPlantation(actor.id);
    expectPermissionDenied({ code: (await tryOpen(actor)) ?? "" });

    await insertPlantation(actor.id, { status: "approved" });
    expect(await tryOpen(actor)).toBeNull();
    const [row] = await sql<{ id: string }>("select id from public.shops where owner_id = $1", [actor.id]);
    shops.push(row!.id);
  });

  it("en accepte une par ville, quelle que soit la façon de l'écrire", async () => {
    const actor = await seller();
    await open(actor, "Diannah");
    for (const city of ["diannah", " DIANNAH ", "Diánnah", "Dian-nah"]) {
      expect(await tryOpen(actor, city), city).toBe("PLS02");
    }
    expect(await tryOpen(actor, "Kafountine")).toBeNull();
    const rows = await sql<{ id: string }>("select id from public.shops where owner_id = $1", [actor.id]);
    shops.push(...rows.map((row) => row.id));
  });

  it("s'arrête à cinq, et une boutique fermée libère sa place", async () => {
    const actor = await seller();
    const mine = [];
    for (const city of ["Ville A", "Ville B", "Ville C", "Ville D", "Ville E"]) mine.push(await open(actor, city));
    expect(await tryOpen(actor, "Ville F")).toBe("PLS01");

    await service.from("shops").update({ status: "closed" }).eq("id", mine[0]!);
    expect(await tryOpen(actor, "Ville A")).toBeNull();
    const rows = await sql<{ id: string }>("select id from public.shops where owner_id = $1", [actor.id]);
    shops.push(...rows.map((row) => row.id));
  });

  it("naît brouillon, invisible, sans que la personne puisse changer cet état", async () => {
    const actor = await seller();
    const id = await open(actor);
    expect(await stateOf(id)).toEqual({ status: "draft", reason: null });
    expect(await visible(id)).toBe(false);

    for (const change of [{ status: "active" as const }, { logo_path: "x/y.webp" }, { owner_id: actor.id }]) {
      expectPermissionDenied((await actor.client.from("shops").update(change).eq("id", id)).error);
    }
    expectPermissionDenied(
      (await actor.client.from("shops").insert({ owner_id: actor.id, ...fields("Autre"), status: "active" })).error,
    );
  });

  it("ne dit à personne si une autre personne peut ouvrir", async () => {
    const [actor, other] = await Promise.all([seller(), createActor()]);
    expect((await actor.client.rpc("can_open_shop", { p_user_id: actor.id })).data).toBe(true);
    expect((await other.client.rpc("can_open_shop", { p_user_id: actor.id })).data).toBe(false);
  });
});

describe("l'abonnement", () => {
  it("un paiement confirmé ouvre la boutique pour un mois et donne le rôle de vendeur", async () => {
    const actor = await seller();
    const id = await open(actor);
    expect(await isSeller(actor.id)).toBe(false);

    const subscription = await paid(id);
    expect(await stateOf(id)).toEqual({ status: "active", reason: null });
    expect(await visible(id)).toBe(true);
    expect(await isSeller(actor.id)).toBe(true);

    const [period] = await sql<{ start: Date; end: Date }>(
      "select period_start as start, expires_at as end from public.shop_subscriptions where id = $1",
      [subscription.id],
    );
    expect(period!.end.toISOString()).toBe(addMonth(period!.start).toISOString());
  });

  it("un renouvellement anticipé s'ajoute à la période en cours", async () => {
    const actor = await seller();
    const id = await open(actor);
    await paid(id);
    await paid(id);

    const rows = await sql<{ start: Date; end: Date }>(
      "select period_start as start, expires_at as end from public.shop_subscriptions where shop_id = $1 order by period_start",
      [id],
    );
    expect(rows[1]!.start.toISOString()).toBe(rows[0]!.end.toISOString());
  });

  it("le même paiement annoncé deux fois n'ajoute rien", async () => {
    const actor = await seller();
    const id = await open(actor);
    const subscription = await paid(id);
    expect(await settle(subscription.txRef)).toBe("unchanged");
    expect(await sql("select 1 from public.shop_subscriptions where shop_id = $1 and status = 'active'", [id])).toHaveLength(1);
  });

  it("un second paiement du même mois est mis de côté pour remboursement", async () => {
    const actor = await seller();
    const id = await open(actor);
    const subscription = await paid(id);
    expect(await settle(subscription.txRef, { transaction: "autre-transaction" })).toBe("duplicate_payment");
  });

  it.each([
    ["un montant plus faible", { amount: 100 }],
    ["une autre devise sans conversion", { currency: "USD" }],
  ])("%s n'ouvre rien", async (_label, changes) => {
    const actor = await seller();
    const id = await open(actor);
    const subscription = await pending(id);
    expect(await settle(subscription.txRef, changes)).toBe("anomaly");
    expect(await visible(id)).toBe(false);
  });

  it("accepte le montant converti en dollars par la page de paiement", async () => {
    const actor = await seller();
    const id = await open(actor);
    const subscription = await pending(id);
    expect(await settle(subscription.txRef, { amount: 577, currency: "USD", converted: true })).toBe("succeeded");
    expect(await visible(id)).toBe(true);
  });

  it("un paiement refusé ou encore en cours n'ouvre rien", async () => {
    const actor = await seller();
    const id = await open(actor);
    const subscription = await pending(id);
    expect(await settle(subscription.txRef, { status: "PENDING" })).toBe("pending");
    expect(await settle(subscription.txRef, { status: "FAILED" })).toBe("failed");
    expect(await visible(id)).toBe(false);
  });

  it("un paiement pour une boutique fermée entre-temps ne la rouvre pas", async () => {
    const actor = await seller();
    const id = await open(actor);
    const subscription = await pending(id);
    await service.from("shops").update({ status: "closed" }).eq("id", id);
    expect(["closed_shop", "anomaly"]).toContain(await settle(subscription.txRef));
    expect((await stateOf(id))?.status).toBe("closed");
  });
});

describe("l'échéance et les rappels", () => {
  it("une boutique échue disparaît avant même la tâche, qui la suspend ensuite", async () => {
    const actor = await seller();
    const id = await open(actor);
    await paid(id);
    await endsIn(id, -1);
    expect(await visible(id)).toBe(false);
    expect((await stateOf(id))?.status).toBe("active");

    await service.rpc("expire_subscriptions");
    expect(await stateOf(id)).toEqual({ status: "suspended", reason: "expired" });

    await paid(id);
    expect(await stateOf(id)).toEqual({ status: "active", reason: null });
  });

  it("rappelle une semaine puis la veille, et plus rien après un renouvellement", async () => {
    const actor = await seller();
    const id = await open(actor);
    await paid(id);
    expect(await reminders(id)).toEqual([]);

    await endsIn(id, 6 * 24);
    expect(await reminders(id)).toEqual(["week"]);
    await sql("update public.shop_subscriptions set reminded_week_at = now() where shop_id = $1", [id]);
    expect(await reminders(id)).toEqual([]);

    await sql("update public.shop_subscriptions set expires_at = now() + interval '30 hours' where shop_id = $1", [id]);
    expect(await reminders(id)).toEqual(["day"]);

    await paid(id);
    expect(await reminders(id)).toEqual([]);
  });
});

describe("la modération et la fermeture", () => {
  it("une boutique suspendue disparaît, et payer ne la rétablit pas", async () => {
    const [actor, moderator] = await Promise.all([seller(), createActor(["moderator"])]);
    const id = await open(actor);
    await paid(id);

    await service.rpc("moderate_shop", { p_actor_id: moderator.id, p_shop_id: id, p_suspend: true });
    expect(await visible(id)).toBe(false);
    await paid(id);
    expect(await stateOf(id)).toEqual({ status: "suspended", reason: "moderation" });

    await service.rpc("moderate_shop", { p_actor_id: moderator.id, p_shop_id: id, p_suspend: false });
    expect(await visible(id)).toBe(true);
  });

  it("la suspension est réservée à l'équipe et au serveur", async () => {
    const actor = await seller();
    const id = await open(actor);
    expectPermissionDenied(
      (await actor.client.rpc("moderate_shop", { p_actor_id: actor.id, p_shop_id: id, p_suspend: true })).error,
    );
    const refused = await service.rpc("moderate_shop", { p_actor_id: actor.id, p_shop_id: id, p_suspend: true });
    expect(refused.error?.code).toBe("PL403");
  });

  it("fermer la dernière boutique retire le rôle de vendeur", async () => {
    const actor = await seller();
    const id = await open(actor);
    await paid(id);
    await service.from("shops").update({ status: "closed" }).eq("id", id);
    expect(await isSeller(actor.id)).toBe(false);
    expect(await visible(id)).toBe(false);
    const reopened = await service.from("shops").update({ status: "active" }).eq("id", id);
    expect(reopened.error?.code).toBe("PL409");
  });

  it("supprimer le compte ferme la boutique et efface ses coordonnées", async () => {
    const actor = await seller();
    const id = await open(actor);
    await paid(id);
    await sql("delete from public.plantations where user_id = $1", [actor.id]);
    await sql("delete from auth.users where id = $1", [actor.id]);

    const [row] = await sql(
      "select owner_id, status::text, name, address, phone, description, logo_path from public.shops where id = $1",
      [id],
    );
    expect(row).toEqual({
      owner_id: null,
      status: "closed",
      name: "Boutique fermée",
      address: "Compte supprimé",
      phone: null,
      description: "Compte supprimé",
      logo_path: null,
    });
    // L'historique des paiements reste : il sert à la comptabilité.
    expect(await sql("select 1 from public.shop_subscriptions where shop_id = $1", [id])).toHaveLength(1);
  });
});

describe("la date d'un mois plus tard", () => {
  it.each(["2026-01-31T10:00:00Z", "2028-01-31T00:00:00Z", "2026-12-15T23:59:59Z", "2026-03-31T12:00:00Z"])(
    "est la même en TypeScript et en SQL pour %s",
    async (from) => {
      const [row] = await sql<{ next: Date }>("select private.add_month($1::timestamptz) as next", [from]);
      expect(row!.next.toISOString()).toBe(addMonth(new Date(from)).toISOString());
    },
  );
});
