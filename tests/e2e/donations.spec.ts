// Les dons dans un vrai navigateur, avec un faux SasPay (tests/helpers/fake-saspay.ts) : du choix
// du montant au reçu, l'échec, l'abandon, et une adresse de retour manipulée.
import { randomInt, randomUUID } from "node:crypto";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";

import { messages } from "./helpers/pages";
import { localSupabase } from "./helpers/session";

const t = messages.fr.donate;
const supabase = localSupabase();
const domain = "dons-e2e.plantelemonde.test";
/** Les valeurs données au serveur testé (playwright.config.ts) : elles ne doivent sortir nulle part. */
const secrets = ["sk_test_essais_navigateur", "secret-des-essais-navigateur"];

// Sans base locale, aucun don ne peut s'ouvrir.
test.skip(!supabase, "Demande le Supabase local (obligatoire en CI).");

test.beforeEach(async ({ page }) => {
  // Chaque essai a sa propre adresse : les limites de débit ne se partagent pas.
  await page.setExtraHTTPHeaders({ "x-vercel-forwarded-for": `198.51.${randomInt(1, 250)}.${randomInt(1, 250)}` });
  // Le widget de Cloudflare, remplacé : il donne son jeton factice sans sortir sur le réseau.
  await page.route("https://challenges.cloudflare.com/turnstile/v0/api.js**", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.turnstile = {
        render(element, options) { setTimeout(() => options.callback("XXXX.DUMMY.TOKEN.XXXX"), 0); return "widget"; },
        remove() {},
      };`,
    }),
  );
});

async function query<Row extends pg.QueryResultRow>(text: string, values: unknown[] = []): Promise<Row[]> {
  const client = new pg.Client({ connectionString: supabase!.dbUrl });
  await client.connect();
  try {
    return (await client.query<Row>(text, values)).rows;
  } finally {
    await client.end();
  }
}

const donationOf = async (email: string) =>
  (await query<{ status: string; tx_ref: string }>("select status, tx_ref from public.donations where donor_email = $1", [email]))[0];

test.afterAll(async () => {
  if (!supabase) return;
  for (const table of ["receipts", "payment_transactions"]) {
    await query(`delete from public.${table} where donation_id in (select id from public.donations where donor_email like $1)`, [`%@${domain}`]);
  }
  await query("delete from public.donations where donor_email like $1", [`%@${domain}`]);
});

/** Choisit 5 000 francs en Mobile Money, écrit nom et adresse, et arrive sur la page de paiement. */
async function startDonation(page: Page) {
  const email = `${randomUUID()}@${domain}`;
  await page.goto("/fr/sponsoring");
  await page.getByText(t.methods.mobileMoney.name, { exact: true }).click();
  await page.getByText(/^5\s000\sF\sCFA$/).click();
  await page.getByLabel(t.fields.name).fill("Awa Diatta");
  await page.getByLabel(t.fields.email).fill(email);
  await page.getByRole("button", { name: /^Sponsoriser un arbre\s:\s5\s000\sF\sCFA$/ }).click();
  await expect(page.getByRole("heading", { name: "Faux SasPay" })).toBeVisible();
  await expect(page.getByText("5000.00 XOF")).toBeVisible();
  return email;
}

const main = (page: Page) => page.getByRole("main");

test("du choix du montant jusqu'au reçu", async ({ page }) => {
  const served: string[] = [];
  page.on("response", async (response) => {
    if (!response.url().startsWith("http://localhost")) return;
    served.push(await response.text().catch(() => ""));
  });
  const email = await startDonation(page);

  await page.getByRole("button", { name: "Payer" }).click();

  await expect(page).toHaveURL(/\/fr\/sponsoring\/retour\?ref=DON-[A-Z0-9]{16}&t=/);
  await expect(main(page).getByRole("status")).toContainText("Merci");
  await expect.poll(async () => (await donationOf(email))?.status).toBe("succeeded");
  await main(page).getByRole("link", { name: t.result.receipt }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.receipt.title);
  await expect(main(page).getByText(/^PLM-\d{4}-\d{6}$/)).toBeVisible();
  await expect(main(page).getByText("Awa Diatta")).toBeVisible();
  await expect(main(page).getByText(/5\s000\sF\sCFA/)).toBeVisible();

  // Imprimé, le reçu est seul : ni en-tête, ni menus, ni bouton.
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("body > header, header").first()).toBeHidden();
  await expect(page.getByRole("button", { name: t.receipt.print })).toBeHidden();
  await expect(main(page).getByText("Awa Diatta")).toBeVisible();

  // Ni la clé ni le secret de SasPay dans une page, un script ou une réponse.
  expect(served.length).toBeGreaterThan(5);
  for (const secret of secrets) expect(served.filter((body) => body.includes(secret))).toEqual([]);
});

test("un paiement refusé ne donne aucun reçu", async ({ page }) => {
  const email = await startDonation(page);

  await page.getByRole("button", { name: "Faire échouer" }).click();
  await page.getByRole("link", { name: "Revenir au site" }).click();

  await expect(main(page).getByRole("status")).toContainText("n’a pas abouti");
  await expect(main(page).getByRole("link", { name: t.result.retry })).toBeVisible();
  await expect(main(page).getByRole("link", { name: t.result.receipt })).toHaveCount(0);
  expect((await donationOf(email))?.status).toBe("failed");
});

test("un paiement abandonné reste en attente, quoi que dise l'adresse de retour", async ({ page }) => {
  const email = await startDonation(page);

  await page.getByRole("link", { name: "Abandonner" }).click();
  await expect(main(page).getByRole("status")).toContainText("Nous attendons");

  const returned = new URL(page.url());
  for (const [name, value] of [["status", "succeeded"], ["success", "true"], ["transaction_id", randomUUID()]]) {
    returned.searchParams.set(name!, value!);
  }
  await page.goto(returned.toString());
  await expect(main(page).getByRole("status")).toContainText("Nous attendons");
  await expect(main(page).getByRole("link", { name: t.result.receipt })).toHaveCount(0);

  // Le reçu n'existe pas, même avec le bon lien. (La réponse reste en 200 : le segment « don » a un
  // écran de chargement, qui la commence avant de savoir.)
  returned.pathname = "/fr/sponsoring/recu";
  await page.goto(returned.toString());
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(messages.fr.errors.notFoundTitle);
  await expect(page.getByText("Awa Diatta")).toHaveCount(0);
  expect((await donationOf(email))?.status).toBe("pending");
});

test("un lien falsifié ne montre rien, et aucun appel du navigateur ne confirme un don", async ({ page, baseURL }) => {
  const email = await startDonation(page);
  const { tx_ref: ref } = (await donationOf(email))!;

  await page.goto(`/fr/sponsoring/retour?ref=${ref}&t=4000000000.${"a".repeat(43)}`);
  await expect(main(page).getByText(t.result.unknown)).toBeVisible();

  const forged = await page.request.post("/api/webhooks/saspay", {
    headers: { origin: baseURL!, "content-type": "application/json" },
    data: { event: "transaction.success", data: { id: randomUUID() } },
  });
  expect(forged.status()).toBe(401);
  expect((await donationOf(email))?.status).toBe("pending");
});

test("la page reste sûre et accessible", async ({ page }) => {
  const response = await page.goto("/fr/sponsoring");
  const policy = response!.headers()["content-security-policy"]!;
  // Le navigateur ne parle jamais à SasPay : la page de paiement est une simple redirection.
  expect(policy).not.toContain("saspay");
  expect(policy).not.toContain("127.0.0.1:3199");

  await expect(page.getByRole("button", { name: /Sponsoriser un arbre :/ })).toBeVisible();
  const results = await new AxeBuilder({ page }).include("main").analyze();
  expect(results.violations).toEqual([]);

  // Tout se choisit au clavier.
  await page.getByRole("radio", { name: /Carte bancaire/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: /Mobile Money/ })).toBeChecked();
});

test("la page tient sur un téléphone, avec de gros boutons", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "Mesure faite à 375 px.");
  await page.goto("/fr/sponsoring");

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  for (const label of [/^10\s\$US$/, /Carte bancaire/]) {
    const box = await page.locator("main label", { hasText: label }).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(48);
  }
});
