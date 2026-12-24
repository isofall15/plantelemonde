// Les boutiques dans un vrai navigateur, avec un faux SasPay : de la condition manquante à la page
// publique, puis la fermeture. Chaque essai a son compte.
import { randomInt } from "node:crypto";

import { expect as baseExpect, test } from "@playwright/test";
import pg from "pg";
import sharp from "sharp";

import { messages } from "./helpers/pages";
import { expectSoundScreen } from "./helpers/screens";
import { localSupabase, temporaryAccount } from "./helpers/session";
import { discard, plantFor, type Account } from "./helpers/trees";

// Pages rendues à chaque requête et logo ré-encodé : large sur une machine chargée.
const expect = baseExpect.configure({ timeout: 30_000 });

const t = messages.fr.dashboard.shops;
const shown = messages.fr.marketplace.shop;
const supabase = localSupabase();

async function query(text: string, values: unknown[]) {
  const client = new pg.Client({ connectionString: supabase!.dbUrl });
  await client.connect();
  try {
    await client.query(text, values);
  } finally {
    await client.end();
  }
}

async function removeShops(ownerId: string) {
  const mine = "select id from public.shops where owner_id = $1";
  await query(`delete from public.payment_transactions where subscription_id in (select id from public.shop_subscriptions where shop_id in (${mine}))`, [ownerId]);
  await query(`delete from public.shop_subscriptions where shop_id in (${mine})`, [ownerId]);
  await query("delete from public.shops where owner_id = $1", [ownerId]);
}

test.describe("boutiques", () => {
  test.skip(!supabase, "Supabase local requis : npm run db:start");
  test.describe.configure({ mode: "default", timeout: 180_000 });

  let account: Account;

  test.beforeEach(async ({ context, page, baseURL }, testInfo) => {
    // Pensé pour un téléphone de 375 px.
    test.skip(testInfo.project.name !== "mobile", "parcours joué sur téléphone");
    account = await temporaryAccount(baseURL!);
    await context.addCookies(account.cookies);
    await page.setExtraHTTPHeaders({ "x-vercel-forwarded-for": `198.51.${randomInt(1, 250)}.${randomInt(1, 250)}` });
  });

  test.afterEach(async () => {
    if (!account) return;
    await removeShops(account.id);
    await discard(account);
  });

  test("sans arbre approuvé, l'écran dit ce qui manque et mène à la plantation", async ({ page }) => {
    await page.goto("/fr/dashboard/boutiques");
    await expect(page.getByText(t.empty)).toBeVisible();
    await expectSoundScreen(page);

    await page.getByRole("link", { name: t.open }).click();

    await expect(page.getByText(t.conditions.tree)).toBeVisible();
    await expect(page.locator("#contenu").getByRole("link", { name: t.conditions.plant })).toBeVisible();
    await expect(page.getByRole("button", { name: t.create })).toHaveCount(0);
    await expectSoundScreen(page);
  });

  test("créer, payer, être vu du public, échoir, renouveler, puis fermer", async ({ page }) => {
    await plantFor(account.id, { status: "approved" });
    await page.goto("/fr/dashboard/boutiques/nouvelle");
    await page.waitForLoadState("networkidle");

    await page.getByLabel(t.fields.name).fill("Pépinière du fleuve");
    await page.getByLabel(t.fields.description).fill("Jeunes plants et compost.");
    await page.getByLabel(t.fields.country).selectOption("SN");
    await page.getByLabel(t.fields.city).fill("Kafountine");
    await page.getByLabel(t.fields.address).fill("Près du marché");
    await expect(page.getByLabel(t.fields.dialCode)).toHaveValue("+221");
    await page.getByLabel(t.fields.phone).fill("77 123 45 67");
    const logo = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#2e9e65" } }).png().toBuffer();
    await page.locator("input[type=file]").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: logo });
    await expectSoundScreen(page);
    await page.getByRole("button", { name: t.create }).click();

    await expect(page).toHaveURL(/\/fr\/dashboard\/boutiques\/[0-9a-f-]{36}$/);
    await expect(page.getByText(t.state.draft, { exact: true })).toBeVisible();
    await expectSoundScreen(page);
    const manage = page.url();
    const shopId = manage.split("/").at(-1)!;

    // Rien n'est public avant le paiement.
    expect((await page.request.get(`/fr/boutique/${shopId}`)).status()).toBe(404);

    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: t.subscription.pay }).click();
    await expect(page.getByRole("heading", { name: "Faux SasPay" })).toBeVisible();
    await expect(page.getByText("3280.00 XOF")).toBeVisible();
    await page.getByRole("button", { name: "Payer" }).click();

    await expect(page).toHaveURL(/\?paiement=SUB-[A-Z0-9]{16}$/);
    await expect(page.getByText(t.subscription.succeeded)).toBeVisible();
    await expect(page.getByText(t.state.active, { exact: true })).toBeVisible();
    await expect(page.getByText(t.history.status.active, { exact: true })).toBeVisible();
    await expectSoundScreen(page);

    // La page publique est mise en cache une minute : le paiement la rafraîchit aussitôt.
    await expect
      .poll(async () => (await page.request.get(`/fr/boutique/${shopId}`)).status(), { timeout: 90_000, intervals: [2000] })
      .toBe(200);
    await page.goto(`/fr/boutique/${shopId}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pépinière du fleuve");
    await expect(page.getByRole("link", { name: shown.call })).toHaveAttribute("href", "tel:+221771234567");
    await expect(page.getByRole("link", { name: shown.whatsapp })).toHaveAttribute("href", /^https:\/\/wa\.me\/221771234567\?text=/);
    await expect(page.getByRole("img", { name: /Logo de/ })).toBeVisible();
    await expectSoundScreen(page);

    // Le mois est passé : la tâche du jour suspend la boutique, qui quitte le public.
    await query(
      "update public.shop_subscriptions set period_start = now() - interval '40 days', expires_at = now() - interval '1 hour' where shop_id = $1 and status = 'active'",
      [shopId],
    );
    const job = await page.request.get("/api/cron/subscriptions", {
      headers: { authorization: "Bearer secret-de-tache-des-essais-navigateur" },
    });
    expect(job.status()).toBe(200);
    await expect
      .poll(async () => (await page.request.get(`/fr/boutique/${shopId}`)).status(), { timeout: 90_000, intervals: [2000] })
      .toBe(404);
    await page.goto(manage);
    await expect(page.getByText(t.state.expired, { exact: true })).toBeVisible();
    await expectSoundScreen(page);

    // Payer de nouveau la rouvre, sans rien avoir perdu.
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: t.subscription.renew }).click();
    await page.getByRole("button", { name: "Payer" }).click();
    await expect(page.getByText(t.state.active, { exact: true })).toBeVisible();

    await page.goto(manage);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: t.close.button }).click();
    await page.getByRole("dialog").getByRole("button", { name: t.close.confirm }).click();

    await expect(page.getByText(t.state.closed, { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: t.subscription.renew })).toHaveCount(0);
  });
});
