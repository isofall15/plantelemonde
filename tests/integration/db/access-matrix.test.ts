/**
 * Matrice d'accès : chaque table × chaque opération × chaque rôle.
 *
 * Chaque cas part d'un état connu, tente l'opération avec le vrai JWT de l'acteur, puis regarde
 * dans la base si elle a eu un effet. « Refusé » veut dire « aucun effet », que Postgres ait
 * répondu par une erreur ou que la RLS ait filtré la ligne en silence.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  anonClient,
  cleanup,
  closePool,
  createActor,
  createUser,
  declaration,
  insertPlantation,
  sql,
  treeTypeId,
  type Actor,
  type Client,
} from "./helpers/db";

const actorNames = ["anonyme", "A", "B", "modérateur", "admin", "superadmin"] as const;
type ActorName = (typeof actorNames)[number];

const everyone: ActorName[] = [...actorNames];
const staff: ActorName[] = ["modérateur", "admin", "superadmin"];
const admins: ActorName[] = ["admin", "superadmin"];
const nobody: ActorName[] = [];

const clients = {} as Record<ActorName, Client>;
const ids = {} as Record<ActorName, string | null>;

/** A est le propriétaire des données visées. B est un autre utilisateur ordinaire. */
let owner: Actor;
let plantationId: string;
let photoId: string;
let notificationId: string;
let auditId: string;
let historyId: number;
const rateKey = "matrice:test";

type Case = {
  table: string;
  operation: string;
  allowed: ActorName[];
  /** Remet l'état de départ. */
  reset?: () => Promise<void>;
  /** Tente l'opération et dit si elle a eu un effet. */
  attempt: (client: Client, actor: ActorName) => Promise<boolean>;
};

async function exists(query: string, values: unknown[]) {
  return (await sql(query, values)).length > 0;
}

/** Les quatre opérations sur une table de référence, avec des lignes jetables. */
function referenceCases(
  table: "continents" | "countries" | "tree_types",
  row: { key: string; value: string; insert: string },
  payload: Record<string, unknown>,
): Case[] {
  const remove = () => sql(`delete from public.${table} where ${row.key} = $1`, [row.value]);
  const put = async () => {
    await remove();
    await sql(row.insert);
  };
  const present = () =>
    exists(`select 1 from public.${table} where ${row.key} = $1`, [row.value]);
  const names = { fr: "modifié", en: "changed" };

  return [
    {
      table,
      operation: "select",
      allowed: everyone,
      reset: put,
      attempt: async (client) => {
        const { data } = await client.from(table).select("names").eq(row.key, row.value);
        return (data?.length ?? 0) > 0;
      },
    },
    {
      table,
      operation: "insert",
      allowed: nobody,
      reset: async () => void (await remove()),
      attempt: async (client) => {
        await client.from(table).insert(payload as never);
        return present();
      },
    },
    {
      table,
      operation: "update",
      allowed: nobody,
      reset: put,
      attempt: async (client) => {
        await client.from(table).update({ names }).eq(row.key, row.value);
        return exists(`select 1 from public.${table} where ${row.key} = $1 and names = $2`, [
          row.value,
          names,
        ]);
      },
    },
    {
      table,
      operation: "delete",
      allowed: nobody,
      reset: put,
      attempt: async (client) => {
        await client.from(table).delete().eq(row.key, row.value);
        return !(await present());
      },
    },
  ];
}

/** Les quatre opérations sur une table de compteurs : lecture publique, aucune écriture. */
function counterCases(
  table:
    | "stats_global"
    | "stats_by_continent"
    | "stats_by_country"
    | "stats_by_tree_type"
    | "stats_daily",
  key: string,
  value: () => Promise<unknown>,
  insertValue: () => Promise<unknown>,
): Case[] {
  // 4242 : une valeur qu'aucun déclencheur ne produit pendant ce fichier.
  const marker = 4242;
  const put = async () => {
    await sql(
      `insert into public.${table} (${key}, approved_count) values ($1, 7)
       on conflict (${key}) do update set approved_count = 7`,
      [await value()],
    );
  };
  return [
    {
      table,
      operation: "select",
      allowed: everyone,
      reset: put,
      attempt: async (client) => {
        const { data } = await client.from(table).select("approved_count");
        return (data?.length ?? 0) > 0;
      },
    },
    {
      table,
      operation: "insert",
      allowed: nobody,
      reset: async () => {
        if (table !== "stats_global") {
          await sql(`delete from public.${table} where ${key} = $1`, [await insertValue()]);
        }
      },
      attempt: async (client) => {
        const row = { [key]: await insertValue(), approved_count: marker };
        const { error } = await client.from(table).insert(row as never);
        return error === null;
      },
    },
    {
      table,
      operation: "update",
      allowed: nobody,
      reset: put,
      attempt: async (client) => {
        await client
          .from(table)
          .update({ approved_count: marker } as never)
          .eq(key as never, (await value()) as never);
        return exists(`select 1 from public.${table} where approved_count = $1`, [marker]);
      },
    },
    {
      table,
      operation: "delete",
      allowed: nobody,
      reset: put,
      attempt: async (client) => {
        await client
          .from(table)
          .delete()
          .eq(key as never, (await value()) as never);
        return !(await exists(`select 1 from public.${table} where ${key} = $1`, [
          await value(),
        ]));
      },
    },
  ];
}

/** Les compteurs de la modération : lus par l'équipe seule, écrits par personne. */
function moderationCounterCases(): Case[] {
  const table = "stats_moderation";
  const marker = 4242;
  const reset = async () => void (await sql("select public.rebuild_stats()"));
  return [
    {
      table,
      operation: "select",
      allowed: staff,
      attempt: async (client) => {
        const { data } = await client.from(table).select("pending_count");
        return (data?.length ?? 0) > 0;
      },
    },
    {
      table,
      operation: "insert",
      allowed: nobody,
      attempt: async (client) => {
        const { error } = await client.from(table).insert({ id: true, pending_count: marker });
        return error === null;
      },
    },
    {
      table,
      operation: "update",
      allowed: nobody,
      reset,
      attempt: async (client) => {
        await client.from(table).update({ pending_count: marker }).eq("id", true);
        return exists(`select 1 from public.${table} where pending_count = $1`, [marker]);
      },
    },
    {
      table,
      operation: "delete",
      allowed: nobody,
      attempt: async (client) => {
        await client.from(table).delete().eq("id", true);
        return !(await exists(`select 1 from public.${table}`, []));
      },
    },
  ];
}

async function resetPlantation() {
  await sql("delete from public.plantations where user_id = $1", [owner.id]);
  plantationId = await insertPlantation(owner.id, { message: "avant" });
}

async function resetPhoto() {
  await resetPlantation();
  const rows = await sql<{ id: string }>(
    `insert into public.plantation_photos
       (plantation_id, storage_path, thumbnail_path, medium_path, width, height, size_bytes)
     values ($1, $2, $3, $4, 960, 720, 1000) returning id`,
    [plantationId, `${owner.id}/m/o.webp`, `${owner.id}/m/480.webp`, `${owner.id}/m/960.webp`],
  );
  photoId = rows[0]!.id;
}

async function resetNotification() {
  await sql("delete from public.notifications where user_id = $1", [owner.id]);
  const rows = await sql<{ id: string }>(
    "insert into public.notifications (user_id, type) values ($1, 'plantation.approved') returning id",
    [owner.id],
  );
  notificationId = rows[0]!.id;
}

async function resetAudit() {
  const rows = await sql<{ id: string }>(
    "insert into public.audit_logs (action, entity) values ('test.matrice', 'test') returning id",
  );
  auditId = rows[0]!.id;
}

async function resetHistory() {
  await resetPlantation();
  const rows = await sql<{ id: string }>(
    `insert into public.plantation_history (plantation_id, previous)
     values ($1, '{"message":"plus ancien"}') returning id`,
    [plantationId],
  );
  historyId = Number(rows[0]!.id);
}

async function resetRateLimit() {
  await sql(
    `insert into public.rate_limits (key, window_start, counter) values ($1, now(), 1)
     on conflict (key) do update set counter = 1`,
    [rateKey],
  );
}

let victimId: string;

/**
 * Les partenaires : lus par tous tant qu'ils sont actifs. Depuis le Prompt 24, l'administration les
 * gère par le serveur, qui inscrit chaque geste au journal : plus aucune écriture du navigateur.
 */
function partnerCases(): Case[] {
  const name = "matrice-partenaire";
  const descriptions = { fr: "x" };
  const remove = () => sql("delete from public.partners where name = $1", [name]);
  const put = async (active: boolean) => {
    await remove();
    await sql("insert into public.partners (name, descriptions, category, active) values ($1, $2, 'ngo', $3)", [
      name,
      descriptions,
      active,
    ]);
  };
  const present = (where = "true") => exists(`select 1 from public.partners where name = $1 and ${where}`, [name]);
  const visible = async (client: Client) =>
    ((await client.from("partners").select("name").eq("name", name)).data?.length ?? 0) > 0;

  return [
    { table: "partners", operation: "select (actif)", allowed: everyone, reset: () => put(true), attempt: visible },
    { table: "partners", operation: "select (caché)", allowed: admins, reset: () => put(false), attempt: visible },
    {
      table: "partners",
      operation: "insert",
      allowed: nobody,
      reset: async () => void (await remove()),
      attempt: async (client) => {
        await client.from("partners").insert({ name, descriptions, category: "ngo" });
        return present();
      },
    },
    {
      table: "partners",
      operation: "update",
      allowed: nobody,
      reset: () => put(true),
      attempt: async (client) => {
        await client.from("partners").update({ position: 9 }).eq("name", name);
        return present("position = 9");
      },
    },
    {
      table: "partners",
      operation: "delete",
      allowed: nobody,
      reset: () => put(true),
      attempt: async (client) => {
        await client.from("partners").delete().eq("name", name);
        return !(await present());
      },
    },
  ];
}

/** Les messages de contact : lus par l'administration seule, écrits par le serveur seul. */
function contactCases(): Case[] {
  const email = "matrice-contact@plantelemonde.test";
  const row = { full_name: "Matrice", email, subject: "x", message: "x", ip_hash: "a".repeat(64) };
  const remove = () => sql("delete from public.contact_messages where email = $1", [email]);
  const put = async () => {
    await remove();
    await sql(
      "insert into public.contact_messages (full_name, email, subject, message, ip_hash) values ($1, $2, $3, $4, $5)",
      Object.values(row),
    );
  };
  const present = (where = "true") =>
    exists(`select 1 from public.contact_messages where email = $1 and ${where}`, [email]);

  return [
    {
      table: "contact_messages",
      operation: "select",
      allowed: admins,
      reset: put,
      attempt: async (client) =>
        ((await client.from("contact_messages").select("id").eq("email", email)).data?.length ?? 0) > 0,
    },
    {
      table: "contact_messages",
      operation: "insert",
      allowed: nobody,
      reset: async () => void (await remove()),
      attempt: async (client) => {
        await client.from("contact_messages").insert(row);
        return present();
      },
    },
    {
      table: "contact_messages",
      operation: "update",
      allowed: nobody,
      reset: put,
      attempt: async (client) => {
        await client.from("contact_messages").update({ status: "read" }).eq("email", email);
        return present("status = 'read'");
      },
    },
    {
      table: "contact_messages",
      operation: "delete",
      allowed: nobody,
      reset: put,
      attempt: async (client) => {
        await client.from("contact_messages").delete().eq("email", email);
        return !(await present());
      },
    },
  ];
}

/**
 * Le réseau social : rien ne s'écrit depuis le navigateur. Chacun relit ses commentaires, ses
 * réactions et ses signalements ; l'équipe relit commentaires et signalements.
 */
/** Les dons : la personne lit les siens et leurs reçus, les administrateurs tout ; personne n'écrit. */
function donationCases(): Case[] {
  const txRef = "DON-MATRICE000000000";
  let donationId = "";

  const remove = async () => {
    for (const table of ["receipts", "payment_transactions"] as const) {
      await sql(`delete from public.${table} where donation_id in (select id from public.donations where tx_ref = $1)`, [txRef]);
    }
    await sql("delete from public.donations where tx_ref = $1", [txRef]);
  };
  const reset = async () => {
    await remove();
    const [row] = await sql<{ id: string }>(
      `insert into public.donations (user_id, donor_name, donor_email, locale, amount_minor, currency, tx_ref)
       values ($1, 'Awa', 'matrice-don@plantelemonde.test', 'fr', 500000, 'XOF', $2) returning id`,
      [owner.id, txRef],
    );
    donationId = row!.id;
    await sql(
      `insert into public.payment_transactions (donation_id, tx_ref, expected_amount_minor, currency)
       values ($1, $2, 500000, 'XOF')`,
      [donationId, txRef],
    );
    await sql("insert into public.receipts (donation_id, number, amount_minor, currency) values ($1, 900001, 500000, 'XOF')", [
      donationId,
    ]);
  };

  function tableCases(
    table: "donations" | "payment_transactions" | "receipts",
    column: "id" | "donation_id",
    readers: ActorName[],
    row: () => Record<string, unknown>,
    change: Record<string, unknown>,
  ): Case[] {
    const snapshot = async () =>
      JSON.stringify(await sql(`select * from public.${table} where ${column} = $1`, [donationId]));
    let before = "";
    const fresh = async () => {
      await reset();
      before = await snapshot();
    };
    const changed = async () => (await snapshot()) !== before;
    return [
      {
        table,
        operation: "select",
        allowed: readers,
        reset: fresh,
        attempt: async (client) =>
          ((await client.from(table).select("*").eq(column as never, donationId as never)).data?.length ?? 0) > 0,
      },
      {
        table,
        operation: "insert",
        allowed: nobody,
        reset: fresh,
        attempt: async (client) => (await client.from(table).insert(row() as never)).error === null || changed(),
      },
      {
        table,
        operation: "update",
        allowed: nobody,
        reset: fresh,
        attempt: async (client) => {
          await client.from(table).update(change as never).eq(column as never, donationId as never);
          return changed();
        },
      },
      {
        table,
        operation: "delete",
        allowed: nobody,
        reset: fresh,
        attempt: async (client) => {
          await client.from(table).delete().eq(column as never, donationId as never);
          return changed();
        },
      },
    ];
  }

  return [
    ...tableCases(
      "donations",
      "id",
      ["A", ...admins],
      () => ({ donor_name: "B", donor_email: "b@plantelemonde.test", locale: "fr", amount_minor: 1, currency: "XOF", tx_ref: "DON-MATRICE000000001" }),
      { status: "succeeded" },
    ),
    ...tableCases(
      "payment_transactions",
      "donation_id",
      admins,
      () => ({ donation_id: donationId, tx_ref: txRef, expected_amount_minor: 1, currency: "XOF" }),
      { status: "succeeded" },
    ),
    ...tableCases(
      "receipts",
      "donation_id",
      ["A", ...admins],
      () => ({ donation_id: donationId, number: 900002, amount_minor: 1, currency: "XOF" }),
      { amount_minor: 1 },
    ),
  ];
}

/**
 * Produits (Prompt 23). Le vendeur écrit les siens, sauf leur statut ; photos et clics sont au
 * serveur ; la suppression passe aussi par lui.
 */
function productCases(): Case[] {
  const shopName = "matrice-produits";
  let shopId = "";
  let productId = "";

  const remove = async () => {
    const mine = "select id from public.shops where name = 'matrice-produits'";
    await sql(`delete from public.shop_subscriptions where shop_id in (${mine})`);
    await sql(`delete from public.shops where id in (${mine})`);
    await sql("delete from public.product_categories where id = 99");
  };
  const reset = async () => {
    await remove();
    const [shop] = await sql<{ id: string }>(
      `insert into public.shops (owner_id, name, address, country_code, city, phone, description, status, activated_at)
       values ($1, $2, 'Marché', 'SN', 'Kafountine', '+221771234567', 'Plants', 'active', now()) returning id`,
      [owner.id, shopName],
    );
    shopId = shop!.id;
    await sql(
      `insert into public.shop_subscriptions (shop_id, tx_ref, status, amount_minor, currency, period_start, expires_at)
       values ($1, 'SUB-MATRICEPRODUIT00', 'active', 328000, 'XOF', now(), now() + interval '20 days')`,
      [shopId],
    );
    const [product] = await sql<{ id: string }>(
      `insert into public.products (shop_id, name, price, currency, description, category_id, country_code, city, whatsapp)
       values ($1, 'matrice-produit', 1000, 'XOF', 'Compost', 14, 'SN', 'Kafountine', '+221771234567') returning id`,
      [shopId],
    );
    productId = product!.id;
    await sql(
      `insert into public.product_photos (product_id, position, thumbnail_path, medium_path, width, height, dominant_color)
       values ($1, 1, 'matrice/480.webp', 'matrice/960.webp', 960, 720, '#2e9e65')`,
      [productId],
    );
    await sql("insert into public.product_clicks (product_id, whatsapp) values ($1, 3)", [productId]);
  };

  const snapshot = async () =>
    JSON.stringify([
      await sql("select * from public.products where shop_id = $1 order by name", [shopId]),
      await sql("select * from public.product_photos where product_id = $1 order by position", [productId]),
      await sql("select * from public.product_clicks where product_id = $1", [productId]),
      await sql("select * from public.product_categories order by id"),
    ]);
  let before = "";
  const fresh = async () => {
    await reset();
    before = await snapshot();
  };
  const changed = async () => (await snapshot()) !== before;

  const read = (table: "products" | "product_photos" | "product_clicks", allowed: ActorName[]): Case => ({
    table,
    operation: "select",
    allowed,
    reset: fresh,
    attempt: async (client) => {
      const rows =
        table === "products"
          ? client.from(table).select("*").eq("id", productId)
          : client.from(table).select("*").eq("product_id", productId);
      return ((await rows).data?.length ?? 0) > 0;
    },
  });
  const write = (
    table: "products" | "product_photos" | "product_clicks" | "product_categories",
    operation: "insert" | "update" | "delete",
    allowed: ActorName[],
    run: (client: Client) => PromiseLike<unknown>,
  ): Case => ({
    table,
    operation,
    allowed,
    reset: fresh,
    attempt: async (client) => {
      await run(client);
      return changed();
    },
  });

  return [
    {
      table: "product_categories",
      operation: "select",
      allowed: everyone,
      attempt: async (client) => ((await client.from("product_categories").select("id").eq("id", 14)).data?.length ?? 0) > 0,
    },
    write("product_categories", "insert", nobody, (client) =>
      client.from("product_categories").insert({ id: 99, slug: "matrice", names: { fr: "x", en: "x" } })),
    write("product_categories", "update", nobody, (client) =>
      client.from("product_categories").update({ names: { fr: "x", en: "x" } }).eq("id", 14)),
    write("product_categories", "delete", nobody, (client) => client.from("product_categories").delete().eq("id", 16)),
    read("products", ["A", ...staff]),
    write("products", "insert", ["A"], (client) =>
      client.from("products").insert({
        shop_id: shopId,
        name: "matrice-second",
        price: 500,
        currency: "XOF",
        description: "Graines",
        category_id: 2,
        country_code: "SN",
        city: "Kafountine",
        whatsapp: "+221771234567",
      })),
    write("products", "update", ["A"], (client) => client.from("products").update({ name: "matrice-modifié" }).eq("id", productId)),
    write("products", "delete", nobody, (client) => client.from("products").delete().eq("id", productId)),
    read("product_photos", ["A", ...staff]),
    write("product_photos", "insert", nobody, (client) =>
      client.from("product_photos").insert({
        product_id: productId,
        position: 2,
        thumbnail_path: "matrice/2-480.webp",
        medium_path: "matrice/2-960.webp",
        width: 960,
        height: 720,
        dominant_color: "#2e9e65",
      })),
    write("product_photos", "update", nobody, (client) =>
      client.from("product_photos").update({ medium_path: "matrice/autre.webp" }).eq("product_id", productId)),
    write("product_photos", "delete", nobody, (client) => client.from("product_photos").delete().eq("product_id", productId)),
    read("product_clicks", ["A", ...staff]),
    write("product_clicks", "insert", nobody, (client) => client.from("product_clicks").insert({ product_id: productId, whatsapp: 9 })),
    write("product_clicks", "update", nobody, (client) =>
      client.from("product_clicks").update({ whatsapp: 1000 }).eq("product_id", productId)),
    write("product_clicks", "delete", nobody, (client) => client.from("product_clicks").delete().eq("product_id", productId)),
  ];
}

/**
 * Les boutiques : la personne lit, crée et corrige les siennes, l'équipe les lit. Les abonnements
 * se lisent par leur propriétaire et les administrateurs ; seul le serveur les écrit.
 */
function shopCases(): Case[] {
  const name = "matrice-boutique";
  const txRef = "SUB-MATRICE000000000";
  let shopId = "";

  const remove = async () => {
    const mine = "select id from public.shops where name like 'matrice-%'";
    await sql(`delete from public.payment_transactions where subscription_id in (select id from public.shop_subscriptions where shop_id in (${mine}))`);
    await sql(`delete from public.shop_subscriptions where shop_id in (${mine})`);
    await sql(`delete from public.shops where id in (${mine})`);
  };
  const reset = async () => {
    await remove();
    const [row] = await sql<{ id: string }>(
      `insert into public.shops (owner_id, name, address, country_code, city, phone, description)
       values ($1, $2, 'Marché', 'SN', 'Diannah', '+221771234567', 'Plants') returning id`,
      [owner.id, name],
    );
    shopId = row!.id;
    await sql(
      "insert into public.shop_subscriptions (shop_id, tx_ref, amount_minor, currency) values ($1, $2, 328000, 'XOF')",
      [shopId, txRef],
    );
  };
  // Ouvrir une boutique demande un arbre approuvé, que seul A possède.
  const withTree = async () => {
    await reset();
    await insertPlantation(owner.id, { status: "approved" });
  };

  const snapshot = async () =>
    JSON.stringify([
      await sql("select * from public.shops where name like 'matrice-%' order by city"),
      await sql("select * from public.shop_subscriptions where shop_id = $1", [shopId]),
    ]);
  let before = "";
  const fresh = async () => {
    await reset();
    before = await snapshot();
  };
  const changed = async () => (await snapshot()) !== before;

  return [
    {
      table: "shops",
      operation: "select",
      allowed: ["A", ...staff],
      reset: fresh,
      attempt: async (client) => ((await client.from("shops").select("id").eq("id", shopId)).data?.length ?? 0) > 0,
    },
    {
      table: "shops",
      operation: "insert",
      allowed: ["A"],
      reset: withTree,
      attempt: async (client) => {
        await client.from("shops").insert({
          owner_id: owner.id,
          name: "matrice-seconde",
          address: "Gare",
          country_code: "SN",
          city: "Ziguinchor",
          phone: "+221771234567",
          description: "Plants",
        });
        return exists("select 1 from public.shops where name = 'matrice-seconde'", []);
      },
    },
    {
      table: "shops",
      operation: "update",
      allowed: ["A"],
      reset: fresh,
      attempt: async (client) => {
        await client.from("shops").update({ address: "modifiée" }).eq("id", shopId);
        return changed();
      },
    },
    {
      table: "shops",
      operation: "delete",
      allowed: nobody,
      reset: fresh,
      attempt: async (client) => {
        await client.from("shops").delete().eq("id", shopId);
        return changed();
      },
    },
    {
      table: "shop_subscriptions",
      operation: "select",
      allowed: ["A", ...admins],
      reset: fresh,
      attempt: async (client) =>
        ((await client.from("shop_subscriptions").select("id").eq("shop_id", shopId)).data?.length ?? 0) > 0,
    },
    {
      table: "shop_subscriptions",
      operation: "insert",
      allowed: nobody,
      reset: fresh,
      attempt: async (client) => {
        await client
          .from("shop_subscriptions")
          .insert({ shop_id: shopId, tx_ref: "SUB-MATRICE000000001", amount_minor: 1, currency: "XOF" });
        return changed();
      },
    },
    {
      table: "shop_subscriptions",
      operation: "update",
      allowed: nobody,
      reset: fresh,
      attempt: async (client) => {
        await client.from("shop_subscriptions").update({ status: "cancelled" }).eq("shop_id", shopId);
        return changed();
      },
    },
    {
      table: "shop_subscriptions",
      operation: "delete",
      allowed: nobody,
      reset: fresh,
      attempt: async (client) => {
        await client.from("shop_subscriptions").delete().eq("shop_id", shopId);
        return changed();
      },
    },
  ];
}

function socialCases(): Case[] {
  const word = "motmatrice";
  let commentId = "";
  let reportId = "";

  const resetComment = async () => {
    await resetPlantation();
    await sql("update public.plantations set status = 'approved' where id = $1", [plantationId]);
    const [row] = await sql<{ id: string }>(
      "insert into public.comments (plantation_id, user_id, content) values ($1, $2, 'avant') returning id",
      [plantationId, owner.id],
    );
    commentId = row!.id;
    await sql("insert into public.reactions (plantation_id, user_id, type) values ($1, $2, 'bravo')", [
      plantationId,
      owner.id,
    ]);
    await sql("delete from public.reports where reporter_id = $1", [owner.id]);
    const [report] = await sql<{ id: string }>(
      "insert into public.reports (reporter_id, target_type, target_id, reason) values ($1, 'plantation', $2, 'spam') returning id",
      [owner.id, plantationId],
    );
    reportId = report!.id;
    await sql("insert into public.notification_channels (user_id) values ($1) on conflict do nothing", [owner.id]);
  };
  const resetWord = () => sql("insert into public.banned_words (word) values ($1) on conflict do nothing", [word]);
  const count = async (query: string, values: unknown[]) => (await sql(query, values)).length;

  type Table = "comments" | "reactions" | "reports" | "banned_words" | "plantation_social_counts" | "notification_channels";

  /** Lecture, puis les trois écritures, toutes refusées à tous. */
  function tableCases(
    table: Table,
    readers: ActorName[],
    column: string,
    value: () => unknown,
    writes: { reset: () => Promise<unknown>; row: () => Record<string, unknown>; change: Record<string, unknown> },
  ): Case[] {
    const snapshot = async () =>
      JSON.stringify(await sql(`select * from public.${table} where ${column} = $1 order by 1`, [value()]));
    let before = "";
    const reset = async () => {
      await writes.reset();
      before = await snapshot();
    };
    return [
      {
        table,
        operation: "select",
        allowed: readers,
        reset,
        attempt: async (client) =>
          ((await client.from(table).select("*").eq(column as never, value() as never)).data?.length ?? 0) > 0,
      },
      {
        table,
        operation: "insert",
        allowed: nobody,
        reset,
        attempt: async (client) => (await client.from(table).insert(writes.row() as never)).error === null,
      },
      {
        table,
        operation: "update",
        allowed: nobody,
        reset,
        attempt: async (client) => {
          await client.from(table).update(writes.change as never).eq(column as never, value() as never);
          return (await snapshot()) !== before;
        },
      },
      {
        table,
        operation: "delete",
        allowed: nobody,
        reset,
        attempt: async (client) => {
          await client.from(table).delete().eq(column as never, value() as never);
          return (await count(`select 1 from public.${table} where ${column} = $1`, [value()])) === 0;
        },
      },
    ];
  }

  return [
    ...tableCases("comments", ["A", ...staff], "id", () => commentId, {
      reset: resetComment,
      row: () => ({ plantation_id: plantationId, user_id: owner.id, content: "intrus" }),
      change: { content: "changé" },
    }),
    ...tableCases("reactions", ["A"], "plantation_id", () => plantationId, {
      reset: resetComment,
      row: () => ({ plantation_id: plantationId, user_id: owner.id, type: "heart" }),
      change: { type: "heart" },
    }),
    ...tableCases("reports", ["A", ...staff], "id", () => reportId, {
      reset: resetComment,
      row: () => ({ reporter_id: owner.id, target_type: "profile", target_id: owner.id, reason: "other" }),
      change: { status: "dismissed" },
    }),
    ...tableCases("banned_words", admins, "word", () => word, {
      reset: resetWord,
      row: () => ({ word: "intrus" }),
      change: { word: "change" },
    }),
    ...tableCases("plantation_social_counts", nobody, "plantation_id", () => plantationId, {
      reset: resetComment,
      row: () => ({ plantation_id: plantationId }),
      change: { comments_count: 4242 },
    }),
    ...tableCases("notification_channels", nobody, "user_id", () => owner.id, {
      reset: resetComment,
      row: () => ({ user_id: owner.id }),
      change: { topic: "00000000-0000-4000-8000-000000004242" },
    }),
  ];
}

/**
 * La messagerie : la conversation est entre A et une personne hors matrice. Seule A la lit ; ni B,
 * ni la modération, ni l'administration. A ne lit que sa clé et son coffre, et personne ne lit la clé
 * d'un message signalé. Rien ne s'écrit depuis le navigateur.
 */
function messagingCases(): Case[] {
  let penpal = "";
  let conversationId = "";
  let keyId = "";
  let reportedId = "";
  let otherMessageId = "";

  const message = async () =>
    (
      await sql<{ id: string }>(
        "insert into public.messages (conversation_id, author_id, client_id, content) values ($1, $2, gen_random_uuid(), 'secret') returning id",
        [conversationId, penpal],
      )
    )[0]!.id;

  const reset = async () => {
    penpal ||= (await createUser()).id;
    await sql("delete from public.conversations where user_low = $1 or user_high = $1", [owner.id]);
    await sql("delete from public.user_blocks where blocker_id = $1", [owner.id]);
    const [row] = await sql<{ id: string }>(
      `insert into public.conversations (user_low, user_high, created_by, last_message_at)
       values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $1, now()) returning id`,
      [owner.id, penpal],
    );
    conversationId = row!.id;
    await sql("insert into public.conversation_participants (conversation_id, user_id) values ($1, $2), ($1, $3)", [
      conversationId,
      owner.id,
      penpal,
    ]);
    reportedId = await message();
    otherMessageId = await message();
    await sql("insert into public.reported_message_keys (message_id, message_key) values ($1, repeat('k', 44))", [
      reportedId,
    ]);
    await sql("delete from public.messaging_keys where user_id = $1", [owner.id]);
    const [key] = await sql<{ id: string }>(
      "insert into public.messaging_keys (id, user_id, public_key) values (gen_random_uuid(), $1, repeat('p', 88)) returning id",
      [owner.id],
    );
    keyId = key!.id;
    await sql(
      `insert into public.messaging_vaults (user_id, key_id, wrapped_key, salt, iv, iterations)
       values ($1, $2, repeat('w', 100), repeat('s', 24), repeat('i', 16), 600000)`,
      [owner.id, keyId],
    );
    await sql("insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)", [owner.id, penpal]);
  };

  type Table =
    | "conversations"
    | "conversation_participants"
    | "messages"
    | "user_blocks"
    | "messaging_keys"
    | "messaging_vaults"
    | "reported_message_keys";

  function tableCases(
    table: Table,
    column: string,
    value: () => string,
    row: () => Record<string, unknown>,
    change: Record<string, unknown>,
    readers: ActorName[] = ["A"],
  ): Case[] {
    const snapshot = async () =>
      JSON.stringify(await sql(`select * from public.${table} where ${column} = $1 order by 1, 2`, [value()]));
    let before = "";
    const fresh = async () => {
      await reset();
      before = await snapshot();
    };
    const changed = async () => (await snapshot()) !== before;
    return [
      {
        table,
        operation: "select",
        allowed: readers,
        reset: fresh,
        attempt: async (client) =>
          ((await client.from(table).select("*").eq(column as never, value() as never)).data?.length ?? 0) > 0,
      },
      {
        table,
        operation: "insert",
        allowed: nobody,
        reset: fresh,
        attempt: async (client) => (await client.from(table).insert(row() as never)).error === null || changed(),
      },
      {
        table,
        operation: "update",
        allowed: nobody,
        reset: fresh,
        attempt: async (client) => {
          await client.from(table).update(change as never).eq(column as never, value() as never);
          return changed();
        },
      },
      {
        table,
        operation: "delete",
        allowed: nobody,
        reset: fresh,
        attempt: async (client) => {
          await client.from(table).delete().eq(column as never, value() as never);
          return changed();
        },
      },
    ];
  }

  return [
    ...tableCases(
      "conversations",
      "id",
      () => conversationId,
      () => ({ user_low: owner.id, user_high: owner.id, created_by: owner.id }),
      { last_message_at: "2000-01-01T00:00:00Z" },
    ),
    ...tableCases(
      "conversation_participants",
      "conversation_id",
      () => conversationId,
      () => ({ conversation_id: conversationId, user_id: ids.B }),
      { last_read_at: "2000-01-01T00:00:00Z" },
    ),
    ...tableCases(
      "messages",
      "conversation_id",
      () => conversationId,
      () => ({ conversation_id: conversationId, author_id: owner.id, client_id: conversationId, content: "intrus" }),
      { content: "changé" },
    ),
    ...tableCases(
      "user_blocks",
      "blocker_id",
      () => owner.id,
      () => ({ blocker_id: owner.id, blocked_id: ids.B }),
      { created_at: "2000-01-01T00:00:00Z" },
    ),
    // Chaque ligne proposée à l'écriture serait acceptable : seul un droit manquant la refuse.
    ...tableCases(
      "messaging_keys",
      "user_id",
      () => owner.id,
      () => ({ id: crypto.randomUUID(), user_id: owner.id, public_key: "q".repeat(88), retired_at: new Date().toISOString() }),
      { retired_at: "2000-01-01T00:00:00Z" },
    ),
    ...tableCases(
      "messaging_vaults",
      "user_id",
      () => owner.id,
      () => ({
        user_id: ids.B,
        key_id: keyId,
        wrapped_key: "w".repeat(100),
        salt: "s".repeat(24),
        iv: "i".repeat(16),
        iterations: 600_000,
      }),
      { iterations: 700_000 },
    ),
    ...tableCases(
      "reported_message_keys",
      "message_id",
      () => reportedId,
      () => ({ message_id: otherMessageId, message_key: "z".repeat(44) }),
      { message_key: "z".repeat(44) },
      nobody,
    ),
  ];
}

/**
 * Les outils de l'administration (Prompt 24). Rien ne s'écrit depuis le navigateur, administration
 * comprise ; les réglages et les confirmations de mot de passe ne s'y lisent même pas.
 */
function adminToolCases(): Case[] {
  const slug = "matrice-article";
  const member = "matrice-membre";
  const txRef = "DON-MATRICE000000002";
  const session = "11111111-2222-4333-8444-555555555555";
  const fr = { fr: "x" };
  const bodies = { fr: [{ type: "paragraph", text: "x" }] };

  const article = async (status: "draft" | "published") => {
    await sql("delete from public.articles where slug = $1", [slug]);
    await sql(
      `insert into public.articles (slug, titles, summaries, bodies, status, published_at)
       values ($1, $2, $2, $3, $4::public.article_status, case when $4::text = 'published' then now() end)`,
      [slug, fr, JSON.stringify(bodies), status],
    );
  };
  const teammate = async (active: boolean) => {
    await sql("delete from public.team_members where name = $1", [member]);
    await sql("insert into public.team_members (name, roles, active) values ($1, $2, $3)", [member, fr, active]);
  };
  const section = async () => {
    await sql(
      `insert into public.page_sections (key, bodies) values ('about.history', $1)
       on conflict (key) do update set bodies = excluded.bodies`,
      [JSON.stringify(bodies)],
    );
  };
  let paymentId = "";
  const refund = async () => {
    const paid = "select id from public.donations where tx_ref = $1";
    await sql(`delete from public.refunds where payment_transaction_id in (select id from public.payment_transactions where donation_id in (${paid}))`, [txRef]);
    await sql(`delete from public.payment_transactions where donation_id in (${paid})`, [txRef]);
    await sql("delete from public.donations where tx_ref = $1", [txRef]);
    const [gift] = await sql<{ id: string }>(
      `insert into public.donations (donor_name, donor_email, locale, amount_minor, currency, tx_ref)
       values ('Awa', 'matrice-don@plantelemonde.test', 'fr', 100, 'XOF', $1) returning id`,
      [txRef],
    );
    const [payment] = await sql<{ id: string }>(
      `insert into public.payment_transactions (donation_id, tx_ref, expected_amount_minor, currency)
       values ($1, $2, 100, 'XOF') returning id`,
      [gift!.id, txRef],
    );
    paymentId = payment!.id;
    await sql(
      `insert into public.refunds (payment_transaction_id, amount_minor, currency, provider_reference, reason)
       values ($1, 10, 'XOF', 'matrice', 'x')`,
      [paymentId],
    );
  };
  const setting = async () => {
    await sql(
      "insert into public.app_settings (key, value) values ('comments.open', 'true') on conflict (key) do update set value = 'true'",
    );
  };
  const confirmation = async () => {
    await sql(
      `insert into public.admin_confirmations (user_id, session_id) values ($1, $2)
       on conflict (user_id, session_id) do update set confirmed_at = now()`,
      [owner.id, session],
    );
  };

  type Table =
    | "articles"
    | "team_members"
    | "page_sections"
    | "refunds"
    | "app_settings"
    | "admin_confirmations"
    | "visit_counts";

  /** Les quatre opérations : `readers` lisent, personne n'écrit. */
  function tableCases(
    table: Table,
    column: string,
    value: () => string,
    reset: () => Promise<unknown>,
    readers: ActorName[],
    row: () => Record<string, unknown>,
    change: Record<string, unknown>,
    reading = "select",
  ): Case[] {
    const snapshot = async () => JSON.stringify(await sql(`select * from public.${table} where ${column} = $1`, [value()]));
    let before = "";
    const fresh = async () => {
      await reset();
      before = await snapshot();
    };
    const changed = async () => (await snapshot()) !== before;
    return [
      {
        table,
        operation: reading,
        allowed: readers,
        reset: fresh,
        attempt: async (client) =>
          ((await client.from(table).select("*").eq(column as never, value() as never)).data?.length ?? 0) > 0,
      },
      {
        table,
        operation: `insert (${reading})`,
        allowed: nobody,
        reset: fresh,
        attempt: async (client) => (await client.from(table).insert(row() as never)).error === null || changed(),
      },
      {
        table,
        operation: `update (${reading})`,
        allowed: nobody,
        reset: fresh,
        attempt: async (client) => {
          await client.from(table).update(change as never).eq(column as never, value() as never);
          return changed();
        },
      },
      {
        table,
        operation: `delete (${reading})`,
        allowed: nobody,
        reset: fresh,
        attempt: async (client) => {
          await client.from(table).delete().eq(column as never, value() as never);
          return changed();
        },
      },
    ];
  }

  const newArticle = () => ({ slug: "matrice-intrus", titles: fr, summaries: fr, bodies });
  const newMember = () => ({ name: "matrice-intrus", roles: fr });

  return [
    ...tableCases("articles", "slug", () => slug, () => article("published"), everyone, newArticle, { slug: "matrice-change" }),
    ...tableCases("articles", "slug", () => slug, () => article("draft"), admins, newArticle, { status: "published" }, "select (brouillon)"),
    ...tableCases("team_members", "name", () => member, () => teammate(true), everyone, newMember, { position: 9 }),
    ...tableCases("team_members", "name", () => member, () => teammate(false), admins, newMember, { active: true }, "select (caché)"),
    ...tableCases("page_sections", "key", () => "about.history", section, everyone, () => ({ key: "contact.hours", bodies }), { bodies: { fr: [] } }),
    ...tableCases(
      "refunds",
      "payment_transaction_id",
      () => paymentId,
      refund,
      admins,
      () => ({ payment_transaction_id: paymentId, amount_minor: 1, currency: "XOF", provider_reference: "intrus", reason: "x" }),
      { amount_minor: 1 },
    ),
    ...tableCases("app_settings", "key", () => "comments.open", setting, nobody, () => ({ key: "shops.open", value: false }), { value: false }),
    // Totaux de visite : le serveur seul les lit, après avoir vérifié le rôle.
    ...tableCases(
      "visit_counts",
      "key",
      () => "matrice",
      () => sql("insert into public.visit_counts (day, metric, key, total) values ('1999-01-01', 'view', 'matrice', 1) on conflict do nothing"),
      nobody,
      () => ({ day: "1999-01-02", metric: "view", key: "matrice", total: 1 }),
      { total: 99 },
    ),
    ...tableCases("admin_confirmations", "session_id", () => session, confirmation, nobody, () => ({ user_id: owner.id, session_id: "99999999-2222-4333-8444-555555555555" }), { confirmed_at: "2030-01-01T00:00:00Z" }),
  ];
}

const cases: Case[] = [
  ...referenceCases(
    "continents",
    {
      key: "code",
      value: "ZX",
      insert: `insert into public.continents (code, names) values ('ZX', '{"fr":"x","en":"x"}')`,
    },
    { code: "ZX", names: { fr: "x", en: "x" } },
  ),
  ...referenceCases(
    "countries",
    {
      key: "code",
      value: "ZY",
      insert: `insert into public.countries (code, continent_code, names) values ('ZY', 'AF', '{"fr":"y","en":"y"}')`,
    },
    { code: "ZY", continent_code: "AF", names: { fr: "y", en: "y" } },
  ),
  ...referenceCases(
    "tree_types",
    {
      key: "slug",
      value: "matrix-test",
      insert: `insert into public.tree_types (slug, names) values ('matrix-test', '{"fr":"t","en":"t"}')`,
    },
    { slug: "matrix-test", names: { fr: "t", en: "t" } },
  ),

  ...counterCases(
    "stats_global",
    "id",
    async () => true,
    async () => true,
  ),
  ...counterCases(
    "stats_by_continent",
    "continent_code",
    async () => "AN",
    async () => "OC",
  ),
  ...counterCases(
    "stats_by_country",
    "country_code",
    async () => "AQ",
    async () => "FJ",
  ),
  ...counterCases(
    "stats_by_tree_type",
    "tree_type_id",
    () => treeTypeId("cedar"),
    () => treeTypeId("olive"),
  ),
  ...counterCases(
    "stats_daily",
    "day",
    async () => "1999-01-01",
    async () => "1999-01-02",
  ),

  ...moderationCounterCases(),

  // profiles
  {
    table: "profiles",
    operation: "select (profil de A)",
    allowed: ["A", ...staff],
    attempt: async (client) => {
      const { data } = await client.from("profiles").select("id").eq("id", owner.id);
      return (data?.length ?? 0) > 0;
    },
  },
  {
    table: "profiles",
    operation: "insert",
    allowed: nobody,
    reset: async () => {
      victimId = (await createUser()).id;
      await sql("delete from public.profiles where id = $1", [victimId]);
    },
    attempt: async (client) => {
      await client.from("profiles").insert({ id: victimId } as never);
      return exists("select 1 from public.profiles where id = $1", [victimId]);
    },
  },
  {
    table: "profiles",
    operation: "update (biographie de A)",
    allowed: ["A"],
    reset: async () => void (await sql("update public.profiles set bio = null where id = $1", [owner.id])),
    attempt: async (client) => {
      await client.from("profiles").update({ bio: "nouvelle" }).eq("id", owner.id);
      return exists("select 1 from public.profiles where id = $1 and bio = 'nouvelle'", [owner.id]);
    },
  },
  {
    table: "profiles",
    operation: "update (suspension d'un tiers)",
    allowed: nobody,
    reset: async () => {
      victimId = (await createUser()).id;
    },
    attempt: async (client) => {
      await client.from("profiles").update({ status: "suspended" }).eq("id", victimId);
      return exists("select 1 from public.profiles where id = $1 and status = 'suspended'", [
        victimId,
      ]);
    },
  },
  {
    table: "profiles",
    operation: "delete (profil de A)",
    allowed: nobody,
    attempt: async (client) => {
      await client.from("profiles").delete().eq("id", owner.id);
      return !(await exists("select 1 from public.profiles where id = $1", [owner.id]));
    },
  },

  // user_roles
  {
    table: "user_roles",
    operation: "select (rôles de A)",
    allowed: ["A", ...admins],
    attempt: async (client) => {
      const { data } = await client.from("user_roles").select("role").eq("user_id", owner.id);
      return (data?.length ?? 0) > 0;
    },
  },
  {
    table: "user_roles",
    operation: "insert (rôle seller pour A)",
    allowed: nobody,
    reset: async () =>
      void (await sql("delete from public.user_roles where user_id = $1 and role = 'seller'", [
        owner.id,
      ])),
    attempt: async (client, actor) => {
      await client
        .from("user_roles")
        .insert({ user_id: owner.id, role: "seller", assigned_by: ids[actor] });
      return exists("select 1 from public.user_roles where user_id = $1 and role = 'seller'", [
        owner.id,
      ]);
    },
  },
  {
    table: "user_roles",
    operation: "update (rôle de A)",
    allowed: nobody,
    attempt: async (client) => {
      await client
        .from("user_roles")
        .update({ role: "superadmin" })
        .eq("user_id", owner.id)
        .eq("role", "user");
      return !(await exists("select 1 from public.user_roles where user_id = $1 and role = 'user'", [
        owner.id,
      ]));
    },
  },
  {
    table: "user_roles",
    operation: "delete (rôle seller de A)",
    allowed: nobody,
    reset: async () =>
      void (await sql(
        "insert into public.user_roles (user_id, role) values ($1, 'seller') on conflict do nothing",
        [owner.id],
      )),
    attempt: async (client) => {
      await client.from("user_roles").delete().eq("user_id", owner.id).eq("role", "seller");
      return !(await exists("select 1 from public.user_roles where user_id = $1 and role = 'seller'", [
        owner.id,
      ]));
    },
  },

  // plantations
  {
    table: "plantations",
    operation: "select (plantation de A)",
    allowed: ["A", ...staff],
    reset: resetPlantation,
    attempt: async (client) => {
      const { data } = await client.from("plantations").select("id").eq("id", plantationId);
      return (data?.length ?? 0) > 0;
    },
  },
  {
    table: "plantations",
    operation: "insert (au nom de A)",
    allowed: ["A"],
    reset: async () => void (await sql("delete from public.plantations where user_id = $1", [owner.id])),
    attempt: async (client) => {
      await client.from("plantations").insert(await declaration(owner.id));
      return exists("select 1 from public.plantations where user_id = $1", [owner.id]);
    },
  },
  {
    table: "plantations",
    operation: "update (contenu de la plantation de A)",
    allowed: ["A"],
    reset: resetPlantation,
    attempt: async (client) => {
      await client.from("plantations").update({ message: "après" }).eq("id", plantationId);
      return exists("select 1 from public.plantations where id = $1 and message = 'après'", [
        plantationId,
      ]);
    },
  },
  {
    table: "plantations",
    // Les décisions, les rôles et les statuts s'écrivent par le serveur (server-writes.test.ts).
    operation: "update (statut de la plantation de A)",
    allowed: nobody,
    reset: resetPlantation,
    attempt: async (client) => {
      await client.from("plantations").update({ status: "approved" }).eq("id", plantationId);
      return exists("select 1 from public.plantations where id = $1 and status = 'approved'", [
        plantationId,
      ]);
    },
  },
  {
    table: "plantations",
    operation: "delete (plantation en attente de A)",
    allowed: ["A"],
    reset: resetPlantation,
    attempt: async (client) => {
      await client.from("plantations").delete().eq("id", plantationId);
      return !(await exists("select 1 from public.plantations where id = $1", [plantationId]));
    },
  },

  // plantation_photos
  {
    table: "plantation_photos",
    operation: "select (photo de A)",
    allowed: ["A", ...staff],
    reset: resetPhoto,
    attempt: async (client) => {
      const { data } = await client.from("plantation_photos").select("id").eq("id", photoId);
      return (data?.length ?? 0) > 0;
    },
  },
  {
    table: "plantation_photos",
    operation: "insert",
    allowed: nobody,
    reset: resetPlantation,
    attempt: async (client) => {
      await client.from("plantation_photos").insert({
        plantation_id: plantationId,
        storage_path: "x/o.webp",
        thumbnail_path: "x/480.webp",
        medium_path: "x/960.webp",
        width: 1,
        height: 1,
        size_bytes: 1,
      });
      return exists("select 1 from public.plantation_photos where plantation_id = $1", [
        plantationId,
      ]);
    },
  },
  {
    table: "plantation_photos",
    operation: "update",
    allowed: nobody,
    reset: resetPhoto,
    attempt: async (client) => {
      await client.from("plantation_photos").update({ width: 4242 }).eq("id", photoId);
      return exists("select 1 from public.plantation_photos where id = $1 and width = 4242", [
        photoId,
      ]);
    },
  },
  {
    table: "plantation_photos",
    operation: "delete",
    allowed: nobody,
    reset: resetPhoto,
    attempt: async (client) => {
      await client.from("plantation_photos").delete().eq("id", photoId);
      return !(await exists("select 1 from public.plantation_photos where id = $1", [photoId]));
    },
  },

  // notifications
  {
    table: "notifications",
    operation: "select (notification de A)",
    allowed: ["A"],
    reset: resetNotification,
    attempt: async (client) => {
      const { data } = await client.from("notifications").select("id").eq("id", notificationId);
      return (data?.length ?? 0) > 0;
    },
  },
  {
    table: "notifications",
    operation: "insert (pour A)",
    allowed: nobody,
    reset: async () => void (await sql("delete from public.notifications where user_id = $1", [owner.id])),
    attempt: async (client) => {
      await client.from("notifications").insert({ user_id: owner.id, type: "plantation.approved" });
      return exists("select 1 from public.notifications where user_id = $1", [owner.id]);
    },
  },
  {
    table: "notifications",
    operation: "update (marquer comme lue la notification de A)",
    allowed: ["A"],
    reset: resetNotification,
    attempt: async (client) => {
      await client.from("notifications").update({ is_read: true }).eq("id", notificationId);
      return exists("select 1 from public.notifications where id = $1 and is_read", [
        notificationId,
      ]);
    },
  },
  {
    table: "notifications",
    operation: "update (contenu de la notification de A)",
    allowed: nobody,
    reset: resetNotification,
    attempt: async (client) => {
      await client.from("notifications").update({ type: "falsifiee" }).eq("id", notificationId);
      return exists("select 1 from public.notifications where id = $1 and type = 'falsifiee'", [
        notificationId,
      ]);
    },
  },
  {
    table: "notifications",
    operation: "delete",
    allowed: nobody,
    reset: resetNotification,
    attempt: async (client) => {
      await client.from("notifications").delete().eq("id", notificationId);
      return !(await exists("select 1 from public.notifications where id = $1", [notificationId]));
    },
  },

  // audit_logs
  {
    table: "audit_logs",
    operation: "select",
    allowed: admins,
    reset: resetAudit,
    attempt: async (client) => {
      const { data } = await client.from("audit_logs").select("id").eq("id", Number(auditId));
      return (data?.length ?? 0) > 0;
    },
  },
  {
    table: "audit_logs",
    operation: "insert",
    allowed: nobody,
    attempt: async (client, actor) => {
      const action = `test.intrusion.${actorNames.indexOf(actor)}.${Date.now()}`;
      await client.from("audit_logs").insert({ action, entity: "test" });
      return exists("select 1 from public.audit_logs where action = $1", [action]);
    },
  },
  {
    table: "audit_logs",
    operation: "update",
    allowed: nobody,
    reset: resetAudit,
    attempt: async (client) => {
      await client.from("audit_logs").update({ entity: "falsifié" }).eq("id", Number(auditId));
      return exists("select 1 from public.audit_logs where id = $1 and entity = 'falsifié'", [
        auditId,
      ]);
    },
  },
  {
    table: "audit_logs",
    operation: "delete",
    allowed: nobody,
    reset: resetAudit,
    attempt: async (client) => {
      await client.from("audit_logs").delete().eq("id", Number(auditId));
      return !(await exists("select 1 from public.audit_logs where id = $1", [auditId]));
    },
  },

  // plantation_history
  {
    table: "plantation_history",
    operation: "select",
    allowed: staff,
    reset: resetHistory,
    attempt: async (client) => {
      const { data } = await client.from("plantation_history").select("id").eq("id", historyId);
      return (data?.length ?? 0) > 0;
    },
  },
  {
    table: "plantation_history",
    operation: "insert",
    allowed: nobody,
    reset: resetHistory,
    attempt: async (client) => {
      await client
        .from("plantation_history")
        .insert({ plantation_id: plantationId, previous: { message: "inventé" } } as never);
      return exists("select 1 from public.plantation_history where previous ->> 'message' = 'inventé'", []);
    },
  },
  {
    table: "plantation_history",
    operation: "update",
    allowed: nobody,
    reset: resetHistory,
    attempt: async (client) => {
      await client
        .from("plantation_history")
        .update({ previous: { message: "falsifié" } } as never)
        .eq("id", historyId);
      return exists("select 1 from public.plantation_history where id = $1 and previous ->> 'message' = 'falsifié'", [
        historyId,
      ]);
    },
  },
  {
    table: "plantation_history",
    operation: "delete",
    allowed: nobody,
    reset: resetHistory,
    attempt: async (client) => {
      await client.from("plantation_history").delete().eq("id", historyId);
      return !(await exists("select 1 from public.plantation_history where id = $1", [historyId]));
    },
  },

  // rate_limits
  {
    table: "rate_limits",
    operation: "select",
    allowed: nobody,
    reset: resetRateLimit,
    attempt: async (client) => {
      const { data } = await client.from("rate_limits").select("key");
      return (data?.length ?? 0) > 0;
    },
  },
  {
    table: "rate_limits",
    operation: "insert",
    allowed: nobody,
    reset: async () => void (await sql("delete from public.rate_limits where key = 'matrice:intrus'")),
    attempt: async (client) => {
      await client
        .from("rate_limits")
        .insert({ key: "matrice:intrus", window_start: new Date().toISOString(), counter: 1 });
      return exists("select 1 from public.rate_limits where key = 'matrice:intrus'", []);
    },
  },
  {
    table: "rate_limits",
    operation: "update",
    allowed: nobody,
    reset: resetRateLimit,
    attempt: async (client) => {
      await client.from("rate_limits").update({ counter: 0 }).eq("key", rateKey);
      return exists("select 1 from public.rate_limits where key = $1 and counter = 0", [rateKey]);
    },
  },
  {
    table: "rate_limits",
    operation: "delete",
    allowed: nobody,
    reset: resetRateLimit,
    attempt: async (client) => {
      await client.from("rate_limits").delete().eq("key", rateKey);
      return !(await exists("select 1 from public.rate_limits where key = $1", [rateKey]));
    },
  },

  ...partnerCases(),
  ...contactCases(),
  ...socialCases(),
  ...messagingCases(),
  ...donationCases(),
  ...shopCases(),
  ...productCases(),
  ...adminToolCases(),
];

beforeAll(async () => {
  owner = await createActor();
  const [other, moderator, admin, superadmin] = await Promise.all([
    createActor(),
    createActor(["moderator"]),
    createActor(["admin"]),
    createActor(["superadmin"]),
  ]);
  Object.assign(clients, {
    anonyme: anonClient(),
    A: owner.client,
    B: other.client,
    modérateur: moderator.client,
    admin: admin.client,
    superadmin: superadmin.client,
  });
  Object.assign(ids, {
    anonyme: null,
    A: owner.id,
    B: other.id,
    modérateur: moderator.id,
    admin: admin.id,
    superadmin: superadmin.id,
  });
});

afterAll(async () => {
  // Avant les comptes : supprimer A rendrait ses boutiques anonymes, donc introuvables par leur nom.
  const mine = "select id from public.shops where name like 'matrice-%'";
  await sql(`delete from public.shop_subscriptions where shop_id in (${mine})`);
  await sql(`delete from public.shops where id in (${mine})`);
  await sql("delete from public.product_categories where id = 99");
  await cleanup();
  await sql("delete from public.continents where code = 'ZX'");
  await sql("delete from public.countries where code = 'ZY'");
  await sql("delete from public.tree_types where slug = 'matrix-test'");
  await sql("delete from public.visit_counts where key = 'matrice'");
  await sql("delete from public.rate_limits where key like 'matrice:%'");
  await sql("delete from public.partners where name = 'matrice-partenaire'");
  await sql("delete from public.contact_messages where email = 'matrice-contact@plantelemonde.test'");
  await sql("delete from public.refunds where provider_reference = 'matrice'");
  for (const table of ["receipts", "payment_transactions"]) {
    await sql(`delete from public.${table} where donation_id in (select id from public.donations where tx_ref like 'DON-MATRICE%')`);
  }
  await sql("delete from public.donations where tx_ref like 'DON-MATRICE%'");
  await sql("delete from public.banned_words where word in ('motmatrice', 'intrus', 'change')");
  await sql("delete from public.articles where slug like 'matrice-%'");
  await sql("delete from public.team_members where name like 'matrice-%'");
  await sql("delete from public.page_sections where key = 'about.history'");
  await sql("delete from public.app_settings where key = 'comments.open'");
  // Les lignes de compteurs posées à la main sont remises d'aplomb.
  await sql("select public.rebuild_stats()");
  await closePool();
});

it("couvre toutes les tables du schéma public", async () => {
  const rows = await sql<{ relname: string }>(
    `select c.relname
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p')
      order by 1`,
  );
  // Une nouvelle table doit entrer dans cette matrice, ou dans celle de son propre prompt.
  expect([...new Set(cases.map((c) => c.table))].sort()).toEqual(rows.map((r) => r.relname));
});

describe.each(cases)("$table — $operation", (testCase) => {
  it.each(actorNames)("%s", async (actor) => {
    await testCase.reset?.();
    const effect = await testCase.attempt(clients[actor], actor);
    expect(effect, testCase.allowed.includes(actor) ? "devait être autorisé" : "devait être refusé")
      .toBe(testCase.allowed.includes(actor));
  });
});
