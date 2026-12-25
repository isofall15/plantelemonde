// Une capture par écran et par projet Playwright, donc à 375, 768 et 1280 px. La grille montre des
// produits avec et sans photo : mêmes rayons, mêmes formes d'image.
import { randomBytes } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import sharp from "sharp";

import { SIGNED_IN_COOKIE } from "../../src/lib/auth/session-hint";
import { writeDiannah } from "./helpers/captures";
import { localSupabase, temporaryAccount, trustedClient } from "./helpers/session";
import { discard, plantFor } from "./helpers/trees";

// Le rendu des polices change d'un système à l'autre : les références ne valent que sous Linux.
test.skip(process.platform !== "linux", "Références produites et comparées sous Linux, dans la CI.");

async function query<Row extends pg.QueryResultRow>(text: string, values: unknown[]): Promise<Row[]> {
  const client = new pg.Client({ connectionString: localSupabase()!.dbUrl });
  await client.connect();
  try {
    return (await client.query<Row>(text, values)).rows;
  } finally {
    await client.end();
  }
}

/** Une boutique ouverte, avec des dates fixes et lointaines : la capture ne change pas d'un jour à l'autre. */
async function openShop(ownerId: string): Promise<string> {
  const [shop] = await query<{ id: string }>(
    `insert into public.shops (owner_id, name, address, country_code, city, phone, description, status, activated_at)
     values ($1, 'Pépinière du littoral', 'Près du marché', 'SN', 'Diannah', '+221771234567', 'Plants', 'active',
             '2026-12-20T10:00:00Z')
     returning id`,
    [ownerId],
  );
  await query(
    `insert into public.shop_subscriptions
       (shop_id, tx_ref, status, amount_minor, currency, period_start, expires_at, confirmed_at, created_at)
     values ($1, $2, 'active', 328000, 'XOF', '2026-12-20T10:00:00Z', '2031-03-15T10:00:00Z',
             '2026-12-20T10:00:00Z', '2026-12-20T10:00:00Z')`,
    [shop!.id, `SUB-${randomBytes(8).toString("hex").toUpperCase()}`],
  );
  return shop!.id;
}

/** Trois produits au nom propre à ces captures ; le premier porte une photo. */
async function products(shopId: string, word: string): Promise<string[]> {
  const rows: [string, number, number][] = [
    ["Plants de manguier greffés", 2500, 12],
    ["Compost mûr de cinq kilos", 1500, 14],
    ["Semences de filao", 500, 1],
  ];
  const ids: string[] = [];
  for (const [index, [name, price, category]] of rows.entries()) {
    const [row] = await query<{ id: string }>(
      `insert into public.products
         (shop_id, name, price, currency, description, category_id, country_code, city, whatsapp, created_at)
       values ($1, $2, $3, 'XOF', 'Cultivé sans produit chimique, à Diannah.', $4, 'SN', 'Diannah', '+221771234567',
               timestamptz '2026-12-20T10:00:00Z' - make_interval(hours => $5))
       returning id`,
      [shopId, `${name} ${word}`, price, category, index],
    );
    ids.push(row!.id);
  }
  return ids;
}

async function addPhoto(ownerId: string, productId: string) {
  const db = trustedClient();
  const path = `${ownerId}/${productId}/capture`;
  const row = { thumbnail_path: `${path}-480.webp`, medium_path: `${path}-960.webp` };
  for (const [name, width, height] of [
    [row.thumbnail_path, 480, 360],
    [row.medium_path, 960, 720],
  ] as const) {
    const body = await sharp({ create: { width, height, channels: 3, background: "#2e9e65" } }).webp().toBuffer();
    const { error } = await db.storage.from("product-photos").upload(name, body, { contentType: "image/webp" });
    if (error) throw new Error(`Photo de test impossible : ${error.message}`);
  }
  await query(
    `insert into public.product_photos (product_id, position, thumbnail_path, medium_path, width, height, dominant_color)
     values ($1, 1, $2, $3, 960, 720, '#2e9e65')`,
    [productId, row.thumbnail_path, row.medium_path],
  );
}

async function removeShops(ownerId: string) {
  const mine = "select id from public.shops where owner_id = $1";
  await query(`delete from public.shop_subscriptions where shop_id in (${mine})`, [ownerId]);
  await query("delete from public.shops where owner_id = $1", [ownerId]);
}

/** Ouvre la page et l'étire à toute sa hauteur : la barre du bas, fixe, ne masque alors rien. */
async function show(page: Page, path: string) {
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 800 });
  await page.goto(path, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready.then(() => null));
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: page.viewportSize()!.width, height });
}

// Un appel par capture, écrit en toutes lettres : la CI les compte pour savoir quoi attendre.
const whole = { fullPage: true, animations: "disabled" } as const;

test("les écrans de la marketplace correspondent à leurs références visuelles", { tag: "@visual" }, async ({
  page,
  context,
  baseURL,
}) => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");
  test.setTimeout(180_000);

  const account = await temporaryAccount(baseURL!);
  // Un mot propre aux captures : la recherche ne montre que ces trois produits, quels que soient les
  // autres produits de la base.
  const word = "capture-grille";
  try {
    await plantFor(account.id, { status: "approved", plantedOn: "2026-11-20" });
    const shopId = await openShop(account.id);
    const [first] = await products(shopId, word);
    await addPhoto(account.id, first!);
    await page.emulateMedia({ reducedMotion: "reduce" });

    // La grille et la fiche, telles qu'un visiteur les voit.
    await show(page, `/fr/marketplace?q=${word}`);
    await expect(page.locator("[data-product-card]")).toHaveCount(3);
    await writeDiannah(page);
    await expect(page).toHaveScreenshot("marketplace.png", whole);
    await show(page, `/fr/marketplace/${first}`);
    await writeDiannah(page);
    await expect(page).toHaveScreenshot("produit.png", whole);

    await context.addCookies([...account.cookies, { name: SIGNED_IN_COOKIE, value: "1", url: baseURL! }]);
    await show(page, `/fr/dashboard/boutiques/${shopId}/produits`);
    await writeDiannah(page);
    await expect(page).toHaveScreenshot("mes-produits.png", whole);
    await show(page, `/fr/dashboard/boutiques/${shopId}/produits/nouveau`);
    await writeDiannah(page);
    await expect(page).toHaveScreenshot("nouveau-produit.png", whole);
  } finally {
    await removeShops(account.id);
    await discard(account);
  }
});
