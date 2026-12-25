// Une capture par écran et par projet Playwright, donc à 375, 768 et 1280 px.
import { randomBytes } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";
import pg from "pg";

import { SIGNED_IN_COOKIE } from "../../src/lib/auth/session-hint";
import { writeDiannah } from "./helpers/captures";
import { localSupabase, temporaryAccount } from "./helpers/session";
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
     values ($1, 'Pépinière du fleuve', 'Près du marché', 'SN', 'Kafountine', '+221771234567',
             'Jeunes plants de manguier, d’anacardier et de filao. Compost et conseils de plantation.',
             'active', '2026-12-20T10:00:00Z')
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

test("les écrans des boutiques correspondent à leurs références visuelles", { tag: "@visual" }, async ({
  page,
  context,
  baseURL,
}) => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");
  test.setTimeout(180_000);

  const account = await temporaryAccount(baseURL!);
  try {
    await plantFor(account.id, { status: "approved", plantedOn: "2026-11-20" });
    const shopId = await openShop(account.id);
    await page.emulateMedia({ reducedMotion: "reduce" });

    // La page publique, telle qu'un visiteur la voit.
    await show(page, `/fr/boutique/${shopId}`);
    await writeDiannah(page);
    await expect(page).toHaveScreenshot("boutique.png", whole);

    await context.addCookies([...account.cookies, { name: SIGNED_IN_COOKIE, value: "1", url: baseURL! }]);
    await show(page, "/fr/dashboard/boutiques");
    await writeDiannah(page);
    await expect(page).toHaveScreenshot("mes-boutiques.png", whole);
    await show(page, `/fr/dashboard/boutiques/${shopId}`);
    await writeDiannah(page);
    await expect(page).toHaveScreenshot("gerer-boutique.png", whole);
    await show(page, "/fr/dashboard/boutiques/nouvelle");
    await writeDiannah(page);
    await expect(page).toHaveScreenshot("nouvelle-boutique.png", whole);
  } finally {
    await removeShops(account.id);
    await discard(account);
  }
});
