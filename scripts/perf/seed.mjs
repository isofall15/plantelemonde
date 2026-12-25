// Jeu de démonstration des mesures de performance : douze arbres publiés avec des photos d'un
// poids réaliste, une boutique avec un produit et une actualité, posés AVANT le build pour que les
// pages préparées à l'avance les montrent.
// Base locale uniquement. `--clean` retire tout.
import { randomBytes, randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import sharp from "sharp";

export const DEMO_EMAIL = "perf-demo@example.test";
export const DEMO_ARTICLE = "demonstration-saison-des-pluies";

const PLACES = [
  ["SN", "Kafountine", 12.92, -16.74],
  ["SN", "Ziguinchor", 12.56, -16.27],
  ["SN", "Dakar", 14.69, -17.44],
  ["GM", "Brikama", 13.27, -16.65],
  ["GW", "Cacheu", 12.27, -16.17],
  ["ML", "Sikasso", 11.32, -5.67],
  ["GN", "Kindia", 10.06, -12.87],
  ["CI", "Korhogo", 9.46, -5.63],
  ["BF", "Banfora", 10.63, -4.76],
  ["MR", "Rosso", 16.51, -15.8],
  ["CV", "Praia", 14.93, -23.51],
  ["FR", "Nantes", 47.22, -1.55],
];

export function localClient(env = process.env) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  // Ces données n'ont rien à faire sur une vraie base : adresse locale exigée.
  if (!url || !key || !["127.0.0.1", "localhost"].includes(new URL(url).hostname)) {
    throw new Error("Mesures : le Supabase local est requis (npm run db:start)");
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

const must = ({ data, error }, what) => {
  if (error) throw new Error(`${what} : ${error.message}`);
  return data;
};

/** Une image qui pèse comme une photo : du bruit adouci (≈ 26 Ko à 480 px, ≈ 100 Ko à 960 px). */
const picture = (width, height) =>
  sharp(randomBytes(width * height * 3), { raw: { width, height, channels: 3 } })
    .blur(1.4)
    .webp({ quality: 72 })
    .toBuffer();

/**
 * La boutique d'essai, ses produits et leurs photos. Un abonnement est une pièce comptable, que la
 * clé de service n'a pas le droit d'effacer : ce ménage-là passe par la base locale elle-même.
 */
async function cleanShop(db, userId, env = process.env) {
  const url = env.SUPABASE_DB_URL;
  if (!url || !["127.0.0.1", "localhost"].includes(new URL(url).hostname)) {
    throw new Error("Mesures : l'adresse de la base locale est requise (SUPABASE_DB_URL)");
  }
  const shops = must(await db.from("shops").select("id").eq("owner_id", userId).limit(10), "Boutiques");
  for (const { id } of shops) {
    const products = must(await db.from("products").select("id").eq("shop_id", id).limit(20), "Produits");
    for (const product of products) {
      const folder = `${userId}/${product.id}`;
      const files = must(await db.storage.from("product-photos").list(folder), "Photos du produit");
      if (files.length > 0) await db.storage.from("product-photos").remove(files.map((file) => `${folder}/${file.name}`));
    }
  }
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const mine = "select id from public.shops where owner_id = $1";
    await client.query(`delete from public.products where shop_id in (${mine})`, [userId]);
    await client.query(`delete from public.shop_subscriptions where shop_id in (${mine})`, [userId]);
    await client.query("delete from public.shops where owner_id = $1", [userId]);
  } finally {
    await client.end();
  }
}

async function seedShop(db, userId, medium, thumbnail) {
  const shop = must(
    await db
      .from("shops")
      .insert({
        owner_id: userId,
        name: "Pépinière de démonstration",
        address: "Marché central",
        country_code: "SN",
        city: "Diannah",
        phone: "+221771234567",
        description: "Des plants d’arbres pour les écoles et les villages.",
        status: "active",
        activated_at: new Date().toISOString(),
      })
      .select("id")
      .single(),
    "Boutique",
  );
  const day = 86_400_000;
  must(
    await db.from("shop_subscriptions").insert({
      shop_id: shop.id,
      tx_ref: `SUB-${randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`,
      status: "active",
      amount_minor: 328_000,
      currency: "XOF",
      period_start: new Date(Date.now() - day).toISOString(),
      expires_at: new Date(Date.now() + 20 * day).toISOString(),
    }),
    "Abonnement",
  );
  const category = must(await db.from("product_categories").select("id").eq("active", true).order("id").limit(1).single(), "Catégorie");
  const product = must(
    await db
      .from("products")
      .insert({
        shop_id: shop.id,
        name: "Plant de baobab",
        price: 2500,
        currency: "XOF",
        description: "En pot, prêt à planter.",
        category_id: category.id,
        country_code: "SN",
        city: "Diannah",
        whatsapp: "+221771234567",
      })
      .select("id")
      .single(),
    "Produit",
  );
  const base = `${userId}/${product.id}/${randomUUID()}`;
  const paths = { medium: `${base}-960.webp`, thumbnail: `${base}-480.webp` };
  for (const [path, body] of [[paths.medium, medium], [paths.thumbnail, thumbnail]]) {
    must(await db.storage.from("product-photos").upload(path, body, { contentType: "image/webp" }), "Photo du produit");
  }
  must(
    await db.from("product_photos").insert({
      product_id: product.id,
      position: 1,
      thumbnail_path: paths.thumbnail,
      medium_path: paths.medium,
      width: 960,
      height: 720,
      dominant_color: "#2e9e65",
    }),
    "Fiche de la photo du produit",
  );
}

export async function cleanDemo(db = localClient()) {
  must(await db.from("articles").delete().eq("slug", DEMO_ARTICLE), "Actualité");
  const users = must(await db.auth.admin.listUsers({ perPage: 1000 }), "Comptes").users;
  const demo = users.find((user) => user.email === DEMO_EMAIL);
  if (!demo) return;

  await cleanShop(db, demo.id);
  const trees = must(await db.from("plantations").select("id").eq("user_id", demo.id).limit(100), "Arbres");
  await db.from("plantations").delete().eq("user_id", demo.id);
  const folders = trees.map((tree) => `${demo.id}/${tree.id}`);
  for (const folder of folders) {
    const files = must(await db.storage.from("plantation-public").list(folder), "Photos");
    if (files.length > 0) await db.storage.from("plantation-public").remove(files.map((file) => `${folder}/${file.name}`));
  }
  must(await db.auth.admin.deleteUser(demo.id), "Retrait du compte");
}

export async function seedDemo(db = localClient()) {
  await cleanDemo(db);
  const { user } = must(
    await db.auth.admin.createUser({
      email: DEMO_EMAIL,
      password: `${randomUUID()}Aa1`,
      email_confirm: true,
      user_metadata: { first_name: "Awa", last_name: "Diatta" },
    }),
    "Compte de démonstration",
  );
  const species = must(await db.from("tree_types").select("id").eq("slug", "mango").single(), "Type d'arbre");
  const medium = await picture(960, 720);
  const thumbnail = await picture(480, 360);

  for (const [index, [country, city, latitude, longitude]] of PLACES.entries()) {
    const tree = must(
      await db
        .from("plantations")
        .insert({
          client_id: randomUUID(),
          user_id: user.id,
          tree_type_id: species.id,
          country_code: country,
          city,
          message: "Un manguier pour l’école",
          latitude,
          longitude,
          location_source: "gps",
          planted_on: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
          status: "approved",
          declared_at: new Date(Date.now() - (index + 1) * 60_000).toISOString(),
        })
        .select("id")
        .single(),
      "Arbre",
    );
    const base = `${user.id}/${tree.id}/${randomUUID()}`;
    const paths = { medium: `${base}-960.webp`, thumbnail: `${base}-480.webp` };
    for (const [path, body] of [[paths.medium, medium], [paths.thumbnail, thumbnail]]) {
      must(await db.storage.from("plantation-public").upload(path, body, { contentType: "image/webp" }), "Photo");
    }
    const photo = must(
      await db
        .from("plantation_photos")
        .insert({
          plantation_id: tree.id,
          storage_path: paths.medium,
          thumbnail_path: paths.thumbnail,
          medium_path: paths.medium,
          dominant_color: "#2e9e65",
          width: 960,
          height: 720,
          size_bytes: medium.byteLength,
        })
        .select("id")
        .single(),
      "Fiche de la photo",
    );
    must(await db.from("plantations").update({ primary_photo_id: photo.id }).eq("id", tree.id), "Photo principale");
  }

  await seedShop(db, user.id, medium, thumbnail);
  must(
    await db.from("articles").insert({
      slug: DEMO_ARTICLE,
      titles: { fr: "La saison des pluies commence" },
      summaries: { fr: "Les premiers plants sont en terre." },
      bodies: { fr: [{ type: "paragraph", text: "Les élèves ont planté les premiers manguiers." }] },
      status: "published",
      published_at: new Date().toISOString(),
    }),
    "Actualité",
  );
}

async function main() {
  if (process.argv.includes("--clean")) return cleanDemo();
  await seedDemo();
  // Les listes gardées d'un build précédent montreraient des données périmées.
  rmSync(resolve(fileURLToPath(import.meta.url), "..", "..", "..", ".next", "cache", "fetch-cache"), {
    recursive: true,
    force: true,
  });
  console.log(`Mesures : ${PLACES.length} arbres, une boutique et une actualité de démonstration posés.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
