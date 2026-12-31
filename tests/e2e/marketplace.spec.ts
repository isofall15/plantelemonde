// La marketplace dans un vrai navigateur : le vendeur publie, corrige et retire un produit ; une
// acheteuse cherche, ouvre WhatsApp puis le chat ; une boutique échue disparaît. Chaque essai a ses
// comptes.
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

import { expect as baseExpect, test, type BrowserContext } from "@playwright/test";
import pg from "pg";
import sharp from "sharp";

import { performanceBudget } from "../../src/constants/performance-budget";
import { SIGNED_IN_COOKIE } from "../../src/lib/auth/session-hint";
import { giveKey, installKey } from "./helpers/keys";
import { messages } from "./helpers/pages";
import { expectSoundScreen } from "./helpers/screens";
import { localSupabase, temporaryAccount } from "./helpers/session";
import { discard, plantFor, type Account } from "./helpers/trees";

// Pages rendues à chaque requête et photos ré-encodées : large sur une machine chargée.
const expect = baseExpect.configure({ timeout: 30_000 });

const t = messages.fr.dashboard.products;
const market = messages.fr.marketplace;
const chat = messages.fr.messaging;

async function query<Row extends pg.QueryResultRow>(text: string, values: unknown[]): Promise<Row[]> {
  const client = new pg.Client({ connectionString: localSupabase()!.dbUrl });
  await client.connect();
  try {
    return (await client.query<Row>(text, values)).rows;
  } finally {
    await client.end();
  }
}

/** Une boutique payée jusque dans `days` jours : ouverte si `days` est positif, échue sinon. */
async function shopOf(ownerId: string, days = 20): Promise<string> {
  const [shop] = await query<{ id: string }>(
    `insert into public.shops (owner_id, name, address, country_code, city, phone, description, status, activated_at)
     values ($1, 'Pépinière des essais', 'Marché', 'SN', $2, '+221771234567', 'Plants', 'active', now())
     returning id`,
    [ownerId, `Ville ${randomUUID().slice(0, 8)}`],
  );
  await query(
    `insert into public.shop_subscriptions (shop_id, tx_ref, status, amount_minor, currency, period_start, expires_at)
     values ($1, $2, 'active', 328000, 'XOF', now() - interval '40 days', now() + make_interval(days => $3))`,
    [shop!.id, `SUB-${randomBytes(8).toString("hex").toUpperCase()}`, days],
  );
  return shop!.id;
}

async function productOf(shopId: string, name: string): Promise<string> {
  const [product] = await query<{ id: string }>(
    `insert into public.products (shop_id, name, price, currency, description, category_id, country_code, city, whatsapp)
     values ($1, $2, 3000, 'XOF', 'Récolté cette saison.', 7, 'SN', 'Kafountine', '+221771234567') returning id`,
    [shopId, name],
  );
  return product!.id;
}

async function removeShops(ownerId: string) {
  const mine = "select id from public.shops where owner_id = $1";
  await query(`delete from public.shop_subscriptions where shop_id in (${mine})`, [ownerId]);
  await query("delete from public.shops where owner_id = $1", [ownerId]);
}

const signIn = (context: BrowserContext, account: Account, baseURL: string) =>
  context.addCookies([...account.cookies, { name: SIGNED_IN_COOKIE, value: "1", url: baseURL }]);

test.describe("marketplace", () => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");
  test.describe.configure({ mode: "default", timeout: 180_000 });

  let seller: Account;
  let buyer: Account | null = null;

  test.beforeEach(async ({ page, baseURL }, testInfo) => {
    // Pensé pour un téléphone de 375 px.
    test.skip(testInfo.project.name !== "mobile", "parcours joué sur téléphone");
    seller = await temporaryAccount(baseURL!);
    await plantFor(seller.id, { status: "approved" });
    await page.setExtraHTTPHeaders({ "x-vercel-forwarded-for": `198.51.${randomInt(1, 250)}.${randomInt(1, 250)}` });
  });

  test.afterEach(async () => {
    if (!seller) return;
    await query("delete from public.conversations where user_low = $1 or user_high = $1", [seller.id]);
    await removeShops(seller.id);
    await discard(seller);
    if (buyer) await discard(buyer);
    buyer = null;
  });

  test("le vendeur publie, corrige puis retire un produit", async ({ page, context, baseURL }) => {
    const shopId = await shopOf(seller.id);
    await signIn(context, seller, baseURL!);
    await page.goto(`/fr/dashboard/boutiques/${shopId}`);
    await page.getByRole("link", { name: messages.fr.dashboard.shops.products }).click();
    await expect(page.locator("[data-product-count]")).toHaveText("0 sur 15 produits");
    await expectSoundScreen(page);

    await page.getByRole("link", { name: t.add }).click();
    await expect(page.getByLabel(t.fields.phone)).toHaveValue("771234567");
    await page.waitForLoadState("networkidle");
    const picture = await sharp({ create: { width: 1200, height: 900, channels: 3, background: "#2e9e65" } }).png().toBuffer();
    await page.locator("input[type=file]").setInputFiles({ name: "compost.png", mimeType: "image/png", buffer: picture });
    await expect(page.getByRole("img", { name: "Photo 1 du produit" })).toBeVisible();
    await page.getByLabel(t.fields.name).fill("Compost mûr");
    await page.getByLabel(t.fields.price).fill("2 500");
    await page.getByLabel(t.fields.category).selectOption({ label: "Engrais biologiques" });
    await page.getByLabel(t.fields.description).fill("Sac de cinq kilos.");
    await page.getByRole("button", { name: t.create }).click();
    // Sans l'engagement, rien n'est publié.
    await expect(page.getByText(t.validation.rulesRequired)).toBeVisible();
    // Le clic a fait défiler la page : un champ à demi glissé sous l'en-tête collant serait jugé « zone
    // tactile trop petite » selon la place que laissent ses boutons. Le contrôle se fait en haut de page.
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expectSoundScreen(page);
    await page.getByLabel(t.fields.rules).check();
    await page.getByRole("button", { name: t.create }).click();

    await expect(page).toHaveURL(/\/produits$/);
    await expect(page.locator("[data-product-count]")).toHaveText("1 sur 15 produits");
    const card = page.locator("[data-own-product]");
    await expect(card).toContainText("Compost mûr");
    await expect(card).toContainText("F CFA");
    await expect(card.locator("img")).toHaveCount(1);
    await expectSoundScreen(page);

    await card.getByRole("link", { name: t.edit }).click();
    await page.waitForLoadState("networkidle");
    await page.getByLabel(t.fields.name).fill("Compost affiné");
    await page.getByRole("button", { name: "Retirer la photo 1" }).click();
    await page.getByRole("button", { name: t.save }).click();

    await expect(page).toHaveURL(/\/produits$/);
    await expect(card).toContainText("Compost affiné");
    await expect(card.locator("img")).toHaveCount(0);

    await page.waitForLoadState("networkidle");
    await card.getByRole("button", { name: t.remove.button }).click();
    await page.getByRole("dialog").getByRole("button", { name: t.remove.confirm }).click();

    await expect(page.getByText(t.empty)).toBeVisible();
    await expect(page.locator("[data-product-count]")).toHaveText("0 sur 15 produits");
  });

  test("une acheteuse cherche, ouvre WhatsApp puis le chat", async ({ page, context, baseURL }) => {
    const shopId = await shopOf(seller.id);
    const word = `miel${randomBytes(4).toString("hex")}`;
    const productId = await productOf(shopId, `Miel de mangrove ${word}`);
    buyer = await temporaryAccount(baseURL!);
    await giveKey(seller.id);
    const key = await giveKey(buyer.id);
    await signIn(context, buyer, baseURL!);
    await installKey(page, key);
    // Aucun essai ne sort vers WhatsApp.
    await context.route("https://wa.me/**", (route) => route.fulfill({ body: "WhatsApp", contentType: "text/plain" }));

    await page.goto("/fr/marketplace");
    await expect(page.locator("[data-marketplace-rules]")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.getByLabel(market.filters.search.label).fill(word);
    await page.getByRole("button", { name: market.filters.search.submit }).click();
    await expect(page).toHaveURL(new RegExp(`q=${word}`));
    const cards = page.locator("[data-product-card]");
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText("F CFA");
    await page.locator("[data-product-filters] summary").click();
    await page.getByLabel(market.filters.category).selectOption("14");
    await expect(page.getByText(market.list.empty.filtered.title)).toBeVisible();
    await page.getByLabel(market.filters.category).selectOption("7");
    await expect(cards).toHaveCount(1);
    await expect(page).toHaveURL(/category=7/);
    await expectSoundScreen(page);

    await cards.getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`/fr/marketplace/${productId}$`));
    await expect(page.getByRole("heading", { level: 1 })).toContainText(word);
    await expect(page.locator("[data-product-price]")).toContainText("F CFA");
    const whatsapp = page.getByRole("link", { name: market.contact.whatsapp });
    await expect(whatsapp).toHaveAttribute("rel", "noopener noreferrer");
    const href = new URL((await whatsapp.getAttribute("href"))!);
    expect(href.origin + href.pathname).toBe("https://wa.me/221771234567");
    expect(href.searchParams.get("text")).toContain(word);
    await expectSoundScreen(page);
    const popup = context.waitForEvent("page");
    await whatsapp.click();
    await (await popup).close();
    await expect
      .poll(async () => (await query<{ whatsapp: number }>("select whatsapp from public.product_clicks where product_id = $1", [productId]))[0]?.whatsapp ?? 0)
      .toBe(1);

    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: market.contact.chat }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(chat.input.label).fill("Bonjour, est-il disponible ?");
    await dialog.getByRole("button", { name: chat.input.send }).click();

    await expect(page).toHaveURL(/\/fr\/dashboard\/messages\/[0-9a-f-]{36}$/);
    await expect(page.locator("[data-conversation-subject]")).toContainText(`Miel de mangrove ${word}`);
    await expect(page.locator("[data-message]")).toContainText("Bonjour, est-il disponible ?");
    await expectSoundScreen(page);
  });

  // La fiche et la boutique se préparent à la demande : `check:bundle`, qui lit les pages écrites à
  // la construction, ne les voit pas.
  test("la fiche d'un produit et la boutique tiennent dans le budget, sans carte ni administration", async ({ request }) => {
    const shopId = await shopOf(seller.id);
    const productId = await productOf(shopId, "Produit pesé");
    const { measurePages, pagesWithAdmin, pagesWithLeaflet } = await import("../../scripts/check-bundle.mjs");
    const build = join(__dirname, "../../.next");
    const pages = await Promise.all(
      [`/fr/marketplace/${productId}`, `/fr/boutique/${shopId}`].map(async (name) => {
        const response = await request.get(name);
        expect(response.status(), name).toBe(200);
        return { name, html: await response.text() };
      }),
    );
    const manifest = JSON.parse(readFileSync(join(build, "build-manifest.json"), "utf8"));
    const textOf = (file: string) => readFileSync(join(build, decodeURIComponent(file)), "utf8");

    for (const measure of measurePages(pages, manifest, (file: string) => gzipSync(textOf(file)).length)) {
      console.log(`${measure.name} : ${(measure.bytes / 1024).toFixed(1)} Ko de JavaScript initial`);
      expect(measure.bytes, measure.name).toBeGreaterThan(0);
      expect(measure.bytes, measure.name).toBeLessThanOrEqual(performanceBudget.initialScriptBytes);
    }
    expect(pagesWithLeaflet(pages, textOf)).toEqual([]);
    expect(pagesWithAdmin(pages, textOf)).toEqual([]);
  });

  test("un visiteur est invité à se connecter ; une boutique échue disparaît", async ({ page }) => {
    const open = await productOf(await shopOf(seller.id), "Produit visible");
    const gone = await productOf(await shopOf(seller.id, -1), "Produit échu");

    await page.goto(`/fr/marketplace/${open}`);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: market.contact.chat }).click();
    const invite = page.locator("[data-login-invite]");
    await expect(invite).toContainText(chat.new.loginPrompt);
    await expect(invite.getByRole("link", { name: chat.new.login })).toHaveAttribute(
      "href",
      `/fr/connexion?next=${encodeURIComponent(`/fr/marketplace/${open}`)}`,
    );
    await expectSoundScreen(page);

    expect((await page.request.get(`/fr/marketplace/${gone}`)).status()).toBe(404);
    const listed = await page.request.get("/api/products?q=echu");
    expect(((await listed.json()) as { data: { items: { id: string }[] } }).data.items.map((item) => item.id)).not.toContain(gone);
  });
});
