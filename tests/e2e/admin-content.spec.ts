// L'administration des contenus, de la boutique et de l'argent, sur le build de production : ce
// qu'elle publie ou retire se voit aussitôt sur le site public. Ce fichier change des pages
// publiques : il passe après tous les autres (projet « contenus » de playwright.config.ts).
import { randomUUID } from "node:crypto";

import { expect as baseExpect, test, type Page } from "@playwright/test";
import pg from "pg";

import { routing } from "../../src/i18n/routing";
import { messages } from "./helpers/pages";
import { expectSoundScreen } from "./helpers/screens";
import { localSupabase, temporaryAccount, trustedClient } from "./helpers/session";
import { discard, plantFor, type Account } from "./helpers/trees";

// Pages rendues à chaque requête : large sur une machine chargée.
const expect = baseExpect.configure({ timeout: 30_000 });

const t = messages.fr.admin;
const supabase = localSupabase();

async function query<Row extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values: unknown[] = []) {
  const client = new pg.Client({ connectionString: supabase!.dbUrl });
  await client.connect();
  try {
    return (await client.query<Row>(text, values)).rows;
  } finally {
    await client.end();
  }
}

async function open(page: Page, path: string) {
  await page.goto(path);
  // Les boutons sont des îlots : on attend que leurs scripts soient là.
  await page.waitForLoadState("networkidle");
}

const main = (page: Page) => page.locator("main");

/** Toutes les adresses de l'administration, dans chaque langue. */
const adminPaths = (["fr", "en"] as const).flatMap((locale) =>
  Object.entries(routing.pathnames)
    .filter(([route]) => route === "/admin" || route.startsWith("/admin/"))
    .map(([, localized]) => {
      const path = typeof localized === "string" ? localized : localized[locale];
      return `/${locale}${path.replace("[id]", randomUUID())}`;
    }),
);

test.describe("administration complète", () => {
  test.skip(!supabase, "Supabase local requis : npm run db:start");
  test.describe.configure({ mode: "default", timeout: 180_000 });

  const tag = randomUUID().slice(0, 8);
  const accounts: Account[] = [];

  async function make(baseURL: string, ...roles: ("moderator" | "admin")[]): Promise<Account> {
    const account = await temporaryAccount(baseURL);
    accounts.push(account);
    if (roles.length > 0) {
      const { error } = await trustedClient()
        .from("user_roles")
        .insert(roles.map((role) => ({ user_id: account.id, role })));
      if (error) throw new Error(`Rôle de test impossible : ${error.message}`);
    }
    return account;
  }

  test.beforeEach(async ({ context, page }) => {
    const octet = () => Math.floor(Math.random() * 250) + 1;
    await context.setExtraHTTPHeaders({ "x-vercel-forwarded-for": `10.${octet()}.${octet()}.${octet()}` });
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test.afterEach(async () => {
    for (const account of accounts.splice(0)) {
      const mine = "select id from public.shops where owner_id = $1";
      await query(`delete from public.products where shop_id in (${mine})`, [account.id]);
      await query(`delete from public.shop_subscriptions where shop_id in (${mine})`, [account.id]);
      await query("delete from public.shops where owner_id = $1", [account.id]);
      await discard(account);
    }
    await query("delete from public.articles where slug like $1", [`essai-${tag}%`]);
    await query("delete from public.partners where name like $1", [`%${tag}`]);
    await query("delete from public.donations where donor_name like $1", [`%${tag}`]);
  });

  test("publier un article : le brouillon reste caché, l'article publié se lit sur le site", async ({ page, context, baseURL }) => {
    const c = t.content.articles;
    const admin = await make(baseURL!, "admin");
    const title = `Saison des pluies ${tag}`;
    const slug = `essai-${tag}`;
    await context.addCookies(admin.cookies);

    await open(page, "/fr/admin/contenus/actualites");
    await expectSoundScreen(page);
    await main(page).getByText(c.new, { exact: true }).click();
    await page.getByLabel(c.fields.titleFr).fill(title);
    await page.getByLabel(c.fields.slug).fill(slug);
    await page.getByLabel(c.fields.summaryFr).fill("Les premiers plants sont en terre.");
    await page.getByLabel(c.fields.bodyFr).fill("# Ce mois-ci\n\n<b>Texte tel quel</b>\n\n- un premier point");
    await expectSoundScreen(page);
    await main(page).getByRole("button", { name: c.save, exact: true }).click();
    await expect(main(page).getByRole("heading", { name: title })).toBeVisible();

    expect((await page.request.get(`/fr/actualites/${slug}`)).status()).toBe(404);

    const [article] = await query<{ id: string }>("select id from public.articles where slug = $1", [slug]);
    await open(page, `/fr/admin/contenus/actualites/${article!.id}`);
    await page.getByLabel(c.fields.status).selectOption("published");
    await main(page).getByRole("button", { name: c.save, exact: true }).click();
    await expect(main(page).getByText(c.saved)).toBeVisible();

    await open(page, "/fr/actualites");
    await main(page).getByRole("link", { name: new RegExp(title) }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(main(page).getByRole("heading", { name: "Ce mois-ci" })).toBeVisible();
    // Le texte reste du texte : aucune balise n'est interprétée.
    await expect(main(page).getByText("<b>Texte tel quel</b>")).toBeVisible();
    await expect(main(page).getByRole("listitem").filter({ hasText: "un premier point" })).toBeVisible();
    await expectSoundScreen(page);

    // Ce que les moteurs et les réseaux lisent : l'article, et son image dessinée à la demande.
    const structured = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(structured.map((json) => JSON.parse(json) as { "@type": string })).toContainEqual(
      expect.objectContaining({ "@type": "Article", headline: title }),
    );
    const image = await page.locator('meta[property="og:image"]').getAttribute("content");
    expect(image).toBe(`${baseURL}/api/og/article/${slug}?lang=fr`);
    const drawn = await page.request.get(image!);
    expect(drawn.status()).toBe(200);
    expect(drawn.headers()["content-type"]).toBe("image/png");
  });

  test("ajouter un partenaire : il apparaît sur la page publique, puis disparaît quand on le désactive", async ({ page, context, baseURL }) => {
    const c = t.content.partners;
    const admin = await make(baseURL!, "admin");
    const name = `École du fleuve ${tag}`;
    await context.addCookies(admin.cookies);
    // La page publique est déjà en cache avant l'ajout.
    await open(page, "/fr/partenaires");

    await open(page, "/fr/admin/contenus/partenaires");
    await expectSoundScreen(page);
    await main(page).getByText(c.add, { exact: true }).click();
    // Le formulaire d'ajout est le premier repli de la page.
    const form = main(page).locator("details").first();
    await form.getByLabel(c.fields.name, { exact: true }).fill(name);
    await form.getByLabel(c.fields.descriptionFr, { exact: true }).fill("Les élèves plantent chaque année.");
    await form.getByLabel(c.fields.position, { exact: true }).fill("1");
    await form.getByRole("button", { name: c.save, exact: true }).click();
    await expect(main(page).getByRole("heading", { name })).toBeVisible();

    await open(page, "/fr/partenaires");
    await expect(main(page).getByRole("heading", { name })).toBeVisible();

    await open(page, "/fr/admin/contenus/partenaires");
    const card = main(page).locator("li").filter({ has: page.getByRole("heading", { name }) });
    await card.getByText(c.edit, { exact: true }).click();
    await card.getByLabel(c.fields.active).uncheck();
    await card.getByRole("button", { name: c.save, exact: true }).click();
    await expect(card.getByText(c.inactive)).toBeVisible();

    await open(page, "/fr/partenaires");
    await expect(main(page).getByText(name)).toHaveCount(0);
  });

  test("suspendre une boutique : ses produits disparaissent du site", async ({ page, context, baseURL }) => {
    const c = t.shops;
    const seller = await make(baseURL!);
    const moderator = await make(baseURL!, "moderator");
    await plantFor(seller.id, { status: "approved" });
    const shopName = `Pépinière ${tag}`;
    const productName = `Plant de baobab ${tag}`;
    const [shop] = await query<{ id: string }>(
      `insert into public.shops (owner_id, name, address, country_code, city, phone, description, status, activated_at)
       values ($1, $2, 'Marché', 'SN', 'Diannah', '+221771234567', 'Plants', 'active', now()) returning id`,
      [seller.id, shopName],
    );
    await query(
      `insert into public.shop_subscriptions (shop_id, tx_ref, status, amount_minor, currency, period_start, expires_at)
       values ($1, $2, 'active', 328000, 'XOF', now() - interval '1 day', now() + interval '20 days')`,
      [shop!.id, `SUB-${randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`],
    );
    const [product] = await query<{ id: string }>(
      `insert into public.products (shop_id, name, price, currency, description, category_id, country_code, city, whatsapp)
       values ($1, $2, 2500, 'XOF', 'En pot.', (select min(id) from public.product_categories where active), 'SN', 'Diannah', '+221771234567')
       returning id`,
      [shop!.id, productName],
    );

    await open(page, `/fr/marketplace/${product!.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(productName);
    // Une boutique sans logo a tout de même une image à montrer quand son lien est partagé.
    const drawn = await page.request.get(`/api/og/shop/${shop!.id}?lang=en`);
    expect(drawn.status()).toBe(200);
    expect(drawn.headers()["content-type"]).toBe("image/png");

    await context.addCookies(moderator.cookies);
    await open(page, "/fr/admin/boutiques?etat=active");
    await expectSoundScreen(page);
    const card = main(page).locator("li").filter({ has: page.getByRole("heading", { name: shopName }) });
    await card.getByRole("button", { name: c.suspend, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: c.suspendTitle });
    await dialog.getByLabel(c.reason, { exact: true }).fill("Vente interdite.");
    await dialog.getByRole("button", { name: c.suspend, exact: true }).click();
    // La boîte se ferme quand la suspension est faite : tant qu'elle est ouverte, la page derrière
    // est masquée, et la fiche semblerait déjà partie.
    await expect(dialog).toHaveCount(0);
    await expect(card).toHaveCount(0);

    expect((await page.request.get(`/fr/marketplace/${product!.id}`)).status()).toBe(404);
    expect((await page.request.get(`/fr/boutique/${shop!.id}`)).status()).toBe(404);
    expect((await page.request.get(`/api/og/shop/${shop!.id}?lang=fr`)).status()).toBe(404);
  });

  test("traiter un signalement : il quitte la file et rejoint les signalements traités", async ({ page, context, baseURL }) => {
    const c = t.reports;
    const planter = await make(baseURL!);
    const moderator = await make(baseURL!, "moderator");
    const message = `Arbre signalé ${tag}`;
    const tree = await plantFor(planter.id, { country: "KI", status: "approved", message });
    await query("insert into public.reports (reporter_id, target_type, target_id, reason) values ($1, 'plantation', $2, 'fake')", [
      moderator.id,
      tree,
    ]);

    await context.addCookies(moderator.cookies);
    await open(page, "/fr/admin/signalements");
    const group = main(page).locator("[data-report-group]").filter({ hasText: message });
    await group.locator('[data-decision="dismissed"]').click();
    const dialog = page.getByRole("dialog", { name: c.dismiss });
    await dialog.getByRole("button", { name: c.dismiss, exact: true }).click();
    await expect(group).toHaveCount(0);

    await main(page).getByRole("link", { name: c.views.handled, exact: true }).click();
    await expect(main(page).getByRole("heading", { name: c.resolutions.dismissed }).first()).toBeVisible();
    await expectSoundScreen(page);
  });

  test("consulter les finances, et le journal de ce qui a été fait", async ({ page, context, baseURL }) => {
    const admin = await make(baseURL!, "admin");
    const donor = `Donatrice ${tag}`;
    await query(
      `insert into public.donations (donor_name, donor_email, locale, amount_minor, currency, status, tx_ref, confirmed_at)
       values ($1, 'don@example.test', 'fr', 10000, 'XOF', 'succeeded', $2, now())`,
      [donor, `DON-${randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`],
    );
    await context.addCookies(admin.cookies);

    await open(page, "/fr/admin/finances");
    await expect(main(page).getByText(donor)).toBeVisible();
    await expectSoundScreen(page);

    for (const view of ["abonnements", "paiements", "anomalies", "remboursements"] as const) {
      await main(page).getByRole("link", { name: t.finances.views[view], exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`vue=${view}$`));
    }

    await open(page, "/fr/admin/journal");
    await expectSoundScreen(page);
    await open(page, "/fr/admin/parametres");
    await expectSoundScreen(page);
    await open(page, "/fr/admin");
    await expectSoundScreen(page);
  });

  test("la modération ne trouve ni les finances, ni le journal, ni les réglages, ni les contenus", async ({ page, context, baseURL }) => {
    const moderator = await make(baseURL!, "moderator");
    await context.addCookies(moderator.cookies);

    for (const path of ["/fr/admin/finances", "/fr/admin/journal", "/fr/admin/parametres", "/fr/admin/contenus", "/fr/admin/utilisateurs"]) {
      expect((await page.goto(path))?.status(), path).toBe(404);
    }
    for (const path of ["/fr/admin/galerie", "/fr/admin/commentaires", "/fr/admin/boutiques", "/fr/admin/produits"]) {
      await open(page, path);
      await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(messages.fr.errors.notFoundTitle);
      await expectSoundScreen(page);
    }
  });

  test("une personne ordinaire est refusée partout, une personne non connectée doit se connecter", async ({ page, context, baseURL }) => {
    expect(adminPaths.length).toBeGreaterThan(20);
    for (const path of adminPaths) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/(?:connexion|sign-in|login)\?next=/);
    }

    const person = await make(baseURL!);
    await context.addCookies(person.cookies);
    for (const path of adminPaths) {
      expect((await page.goto(path))?.status(), path).toBe(404);
    }
  });
});
