// Les pages publiques du Prompt 15 : ordre de l'accueil, boutons, navigation, formulaire de contact
// et accessibilité. La tenue à 375 px, les titres et les liens sont vérifiés pour toutes les pages
// dans base-pages.spec.ts et links.spec.ts.
import { randomInt, randomUUID } from "node:crypto";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";

import { openHydrated } from "./helpers/i18n";
import { messages } from "./helpers/pages";
import { localSupabase } from "./helpers/session";

const { fr } = messages;
const supabase = localSupabase();

/** Le widget de Cloudflare, remplacé : il donne son jeton factice sans sortir sur le réseau. */
async function stubTurnstile(page: Page) {
  await page.route("https://challenges.cloudflare.com/turnstile/v0/api.js**", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.turnstile = {
        render(element, options) {
          element.dataset.ready = "true";
          setTimeout(() => options.callback("XXXX.DUMMY.TOKEN.XXXX"), 0);
          return "widget";
        },
        remove() {},
      };`,
    }),
  );
}

const sections = ["accueil-titre", "compteur", "mission", "chiffres", "accueil-carte", "derniers-arbres", "planteurs", "partenaires", "rejoindre"];

for (const path of ["/fr", "/fr/styleguide/accueil"]) {
  test(`${path} présente toutes ses sections dans l'ordre du cahier des charges`, async ({ page }) => {
    await page.goto(path);

    const found = await page.locator("main [data-section]").evaluateAll((all) => all.map((section) => section.getAttribute("data-section")));
    expect(found).toEqual(sections);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.home.slogan);
  });
}

test.describe("les boutons de l'accueil", () => {
  for (const [name, scope, url] of [
    [fr.home.hero.plant, "main", /\/fr\/connexion\?/],
    [fr.nav.donate, "header", /\/fr\/sponsoring$/],
    [fr.nav.signup, "main", /\/fr\/inscription$/],
    [fr.nav.login, "main", /\/fr\/connexion$/],
    [fr.home.hero.map, "main", /\/fr\/carte$/],
  ] as const) {
    test(`« ${name} » mène à sa page`, async ({ page }) => {
      await page.goto("/fr");

      await page.locator(scope).getByRole("link", { name, exact: true }).click();

      await expect(page).toHaveURL(url);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });
  }
});

test("on passe de l'une à l'autre : À propos, Partenaires, Contact", async ({ page }) => {
  await page.goto("/fr");
  const footer = page.locator("footer");

  for (const [name, url, title] of [
    [fr.nav.about, /\/fr\/a-propos$/, fr.about.title],
    [fr.nav.partners, /\/fr\/partenaires$/, fr.pages.partners.title],
    [fr.nav.contact, /\/fr\/contact$/, fr.pages.contact.title],
  ] as const) {
    await footer.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  }
});

test("les gros boutons de l'accueil et du contact font au moins 48 px", async ({ page }) => {
  for (const path of ["/fr", "/fr/contact"]) {
    await page.goto(path);
    // Le titre d’abord : la mesure qui suit n’attend pas que la page soit affichée.
    await expect(page.locator("main h1")).toBeVisible();
    const boxes = await page
      .locator("main :is(a, button):visible")
      .evaluateAll((all) => all.map((element) => element.getBoundingClientRect().toJSON() as DOMRect));

    expect(boxes.length).toBeGreaterThan(2);
    for (const box of boxes) expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(47.5);
  }
});

for (const path of [
  "/fr/styleguide/accueil",
  "/fr/styleguide/partenaires",
  "/fr/a-propos",
  "/fr/partenaires",
  "/fr/contact",
  "/fr/mentions-legales",
  "/fr/politique-de-confidentialite",
]) {
  test(`${path} ne présente aucune violation axe et ne déborde pas`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await stubTurnstile(page);
    await page.goto(path);

    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();

    expect(violations.map(({ id, help }) => ({ id, help }))).toEqual([]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test.describe("formulaire de contact", () => {
  const sent: string[] = [];

  async function sql<Row>(text: string, values: unknown[]): Promise<Row[]> {
    const client = new pg.Client({ connectionString: supabase!.dbUrl });
    await client.connect();
    try {
      return (await client.query(text, values)).rows as Row[];
    } finally {
      await client.end();
    }
  }

  test.beforeEach(async ({ context, page }) => {
    // Une adresse IP par test : les limites de débit ne s'additionnent pas d'un test à l'autre.
    await context.setExtraHTTPHeaders({ "x-vercel-forwarded-for": `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}` });
    await stubTurnstile(page);
  });

  test.afterEach(async () => {
    if (supabase && sent.length) await sql("delete from public.contact_messages where email = any($1::text[])", [sent.splice(0)]);
  });

  async function fill(page: Page): Promise<string> {
    const email = `e2e-${randomUUID()}@plantelemonde.test`;
    sent.push(email);
    await openHydrated(page, "/fr/contact");
    const field = (label: string) => page.getByLabel(label, { exact: true });
    await field(fr.contact.fields.fullName).fill("Awa Diatta");
    await field(fr.contact.fields.email).fill(email);
    await field(fr.contact.fields.subject).fill("Planter à l’école");
    await field(fr.contact.fields.message).fill("Nous voudrions planter des arbres avec vous.");
    return email;
  }

  test("envoie le message et le dit", async ({ page }) => {
    test.skip(!supabase, "Supabase local requis : npm run db:start");
    const email = await fill(page);

    await page.getByRole("button", { name: fr.contact.submit }).click();

    await expect(page.getByText(fr.contact.sentTitle)).toBeVisible();
    expect(await sql("select subject from public.contact_messages where email = $1", [email])).toEqual([{ subject: "Planter à l’école" }]);
  });

  test("en cas d'échec, l'explique et garde toute la saisie", async ({ page }) => {
    await fill(page);
    // La connexion tombe au moment de l'envoi.
    await page.route("**/fr/contact**", (route) => (route.request().method() === "POST" ? route.abort() : route.fallback()));

    await page.getByRole("button", { name: fr.contact.submit }).click();

    await expect(page.getByRole("alert").filter({ hasText: fr.contact.errors.network })).toBeVisible();
    await expect(page.getByLabel(fr.contact.fields.fullName, { exact: true })).toHaveValue("Awa Diatta");
    await expect(page.getByLabel(fr.contact.fields.message, { exact: true })).toHaveValue("Nous voudrions planter des arbres avec vous.");
  });

  // Une page restée ouverte pendant une mise à jour du site demande une action que le serveur ne
  // connaît plus. C'est le vrai serveur qui la refuse ici : seul l'identifiant demandé est changé.
  test("après une mise à jour du site, propose de recharger la page", async ({ page }) => {
    await fill(page);
    await page.route("**/fr/contact**", (route) => {
      const headers = route.request().headers();
      const action = headers["next-action"];
      if (!action) return route.fallback();
      return route.continue({ headers: { ...headers, "next-action": "0".repeat(action.length) } });
    });

    await page.getByRole("button", { name: fr.contact.submit }).click();

    await expect(page.getByRole("alert").filter({ hasText: fr.contact.errors.outdated })).toBeVisible();
    await expect(page.getByLabel(fr.contact.fields.message, { exact: true })).toHaveValue("Nous voudrions planter des arbres avec vous.");
    await page.unroute("**/fr/contact**");
    await page.getByRole("button", { name: fr.contact.errors.reload }).click();
    await expect(page.getByText(fr.contact.errors.outdated)).toBeHidden();
    await expect(page.getByRole("button", { name: fr.contact.submit })).toBeVisible();
  });
});
