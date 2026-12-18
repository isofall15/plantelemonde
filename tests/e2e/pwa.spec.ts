// L'application installable sur le build de production, avec un vrai Service Worker et le réseau
// coupé : ce que ni les tests unitaires ni les tests d'intégration ne voient.
import { readFileSync, writeFileSync } from "node:fs";

import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test, type BrowserContext, type Page } from "@playwright/test";

import { messages } from "./helpers/pages";
import { localSupabase, temporaryAccount, trustedClient } from "./helpers/session";
import { button, chooseBaobab, choosePhoto, heading, next, writePosition } from "./helpers/wizard";

const expect = baseExpect.configure({ timeout: 30_000 });

const t = messages.fr.offline;
const plant = messages.fr.plant;
const account = messages.fr.auth.account;
// Testing Library comme Playwright lisent les espaces insécables comme des espaces.
const shown = (text: string) => text.replace(/\s+/g, " ");

test.use({ serviceWorkers: "allow" });

// L'un après l'autre : le test de mise à jour change le Service Worker servi à tous.
test.describe.configure({ mode: "default", timeout: 120_000 });

test.beforeEach(async ({ context, page }, testInfo) => {
  // Pensé pour un téléphone de 375 px.
  test.skip(testInfo.project.name !== "mobile", "parcours joué sur téléphone");
  const octet = () => Math.floor(Math.random() * 250) + 1;
  await context.setExtraHTTPHeaders({ "x-vercel-forwarded-for": `10.${octet()}.${octet()}.${octet()}` });
  await page.emulateMedia({ reducedMotion: "reduce" });
});

/** Attend que le Service Worker réponde aux demandes de la page. */
const controlled = (page: Page) =>
  page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((done) => navigator.serviceWorker.addEventListener("controllerchange", done, { once: true }));
    }
  });

// `waitForFunction` n'attend pas une promesse : une réponse asynchrone s'interroge avec `poll`.
const cached = (page: Page, address: string) =>
  expect
    .poll(() => page.evaluate(async (url) => (await caches.match(url, { ignoreVary: true })) !== undefined, address))
    .toBe(true);

// `null` pendant un changement de page (la déconnexion en provoque un) : `poll` réessaie alors.
const hasLocalDatabase = (page: Page) =>
  page
    .evaluate(async () => (await indexedDB.databases()).some(({ name }) => name === "ptm-offline"))
    .catch(() => null);

async function expectAccessible(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations.map(({ id, help, nodes }) => ({ id, help, targets: nodes.map(({ target }) => target) }))).toEqual([]);
}

test.describe("application installable", () => {
  test("le navigateur la juge installable, avec le manifeste de la langue", async ({ context, page }) => {
    for (const [path, file] of [
      ["/fr", "/manifest.json"],
      ["/en", "/manifest.en.json"],
    ] as const) {
      await page.goto(path);
      await controlled(page);
      const session = await context.newCDPSession(page);
      const manifest = await session.send("Page.getAppManifest");

      expect(new URL(manifest.url).pathname).toBe(file);
      expect(manifest.errors).toEqual([]);
      expect((await session.send("Page.getInstallabilityErrors")).installabilityErrors).toEqual([]);
      await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#1A7A4A");
      await session.detach();
    }
  });

  test("sans réseau, les pages vues restent lisibles et les autres mènent à la page de repli", async ({ context, page }) => {
    await page.goto("/fr");
    await controlled(page);
    await cached(page, "/fr");
    await page.goto("/fr/galerie");
    await cached(page, "/fr/galerie");
    const gallery = await page.getByRole("heading", { level: 1 }).innerText();

    await context.setOffline(true);

    await page.goto("/fr/galerie");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(gallery);
    await page.goto("/fr");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(shown(t.banner))).toBeVisible();

    await page.goto("/fr/a-propos");
    await expect(page).toHaveURL(/\/fr\/hors-ligne\?from=%2Ffr%2Fa-propos$/);
    await expect(page.getByRole("heading", { level: 1, name: t.page.title })).toBeVisible();
    await expectAccessible(page);

    await context.setOffline(false);
    await button(page, t.page.retry).click();
    await expect(page).toHaveURL(/\/fr\/a-propos$/);
  });
});

test.describe("planter sans réseau", () => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");

  type Planter = Awaited<ReturnType<typeof temporaryAccount>>;
  let planter: Planter | undefined;

  test.afterEach(async () => {
    await planter?.remove();
    planter = undefined;
  });

  const hint = { name: "ptm_signed_in", value: "1", domain: "localhost", path: "/" };

  /** Une personne connectée qui a ouvert son espace : le téléphone est prêt pour le hors-ligne. */
  async function ready(context: BrowserContext, page: Page, baseURL: string) {
    planter = await temporaryAccount(baseURL);
    await context.addCookies([...planter.cookies, { ...hint }]);
    await page.goto("/fr/dashboard");
    await controlled(page);
    await cached(page, "/api/references/tree-types?locale=fr");
    await cached(page, "/api/references/countries?locale=fr");
    await expect.poll(() => hasLocalDatabase(page)).toBe(true);
    return planter;
  }

  /** De la photo au bouton « Planter », sur le formulaire déjà ouvert. */
  async function fillAndPlant(page: Page, message: string) {
    await choosePhoto(page);
    await next(page);
    await writePosition(page, "12,9234", "-16,7432");
    await next(page);
    await chooseBaobab(page);
    await next(page);
    await page.getByLabel(plant.place.country).selectOption("SN");
    await next(page);
    await page.getByLabel(plant.details.message).fill(message);
    await next(page);
    await expect(heading(page, plant.summary.title)).toBeVisible();
    await button(page, plant.summary.submit).click();
  }

  async function plantOffline(page: Page, message: string) {
    await page.goto("/fr/planter");
    await expect(page).toHaveURL(/\/fr\/hors-ligne\/planter$/);
    await fillAndPlant(page, message);
    await expect(heading(page, plant.done.queuedTitle)).toBeVisible();
  }

  const onServer = async () => {
    const { data, error } = await trustedClient()
      .from("plantations")
      .select("message")
      .eq("user_id", planter!.id)
      .order("declared_at");
    if (error) throw new Error(error.message);
    return data.map((row) => row.message as string);
  };


  test("deux arbres plantés sans réseau partent dans l'ordre quand il revient", async ({ context, page, baseURL }) => {
    // Servi depuis le cache, le script de compression doit garder ses réglages : sinon la photo est
    // traitée sur le fil principal, et le téléphone se fige.
    const workerFailures: string[] = [];
    page.on("console", (message) => {
      if (message.text().includes("worker bootstrap")) workerFailures.push(message.text());
    });
    await ready(context, page, baseURL!);
    await context.setOffline(true);

    await plantOffline(page, "premier arbre");
    await expect(page.getByText(shown(plant.done.queued))).toBeVisible();
    await expectAccessible(page);
    await button(page, plant.done.again).click();
    await fillAndPlant(page, "second arbre");
    await expect(heading(page, plant.done.queuedTitle)).toBeVisible();
    await expect(page.locator("[data-sync-status]")).toContainText("2 arbres à envoyer");

    // L'espace personnel n'est pas gardé : la page de repli montre les arbres du téléphone.
    await page.goto("/fr/dashboard/plantations");
    await expect(page.getByRole("heading", { name: t.list.title })).toBeVisible();
    await expect(page.locator('[data-local-tree="pending"]')).toHaveCount(2);
    await expectAccessible(page);
    expect(await onServer()).toEqual([]);

    await context.setOffline(false);

    await expect.poll(onServer).toEqual(["premier arbre", "second arbre"]);
    expect(workerFailures).toEqual([]);
    await expect(page.locator("[data-local-tree]")).toHaveCount(0);
    await expect(page.locator("[data-sync-status]")).toBeEmpty();
  });

  test("réseau coupé pendant l'envoi : un seul arbre sur le serveur", async ({ context, page, baseURL }) => {
    await ready(context, page, baseURL!);
    let cut = true;
    // Le serveur reçoit tout, mais sa réponse se perd.
    await context.route("**/api/plantations", async (route) => {
      if (!cut || route.request().method() !== "POST") return route.continue();
      cut = false;
      await route.fetch();
      await route.abort("connectionreset");
    });

    await page.goto("/fr/planter");
    await fillAndPlant(page, "arbre coupé");
    await expect(heading(page, plant.done.queuedTitle)).toBeVisible();
    expect(cut).toBe(false);
    expect(await onServer()).toEqual(["arbre coupé"]);

    await page.evaluate(() => window.dispatchEvent(new Event("online")));

    await expect(page.locator("[data-sync-status]")).toBeEmpty();
    expect(await onServer()).toEqual(["arbre coupé"]);
  });

  test("session expirée pendant l'envoi : la file est gardée et repart après la reconnexion", async ({ context, page, baseURL }) => {
    const person = await ready(context, page, baseURL!);
    await context.setOffline(true);
    await plantOffline(page, "arbre en attente");

    await context.clearCookies({ name: /^sb-/ });
    await context.setOffline(false);

    await expect(page.getByText(t.sync.needsLogin)).toBeVisible();
    await expect(page.getByRole("link", { name: t.sync.logIn })).toBeVisible();
    await expectAccessible(page);
    expect(await onServer()).toEqual([]);

    await context.addCookies([...person.cookies, { ...hint }]);
    await page.goto("/fr/dashboard/plantations");

    await expect.poll(onServer).toEqual(["arbre en attente"]);
    await expect(page.locator("[data-sync-status]")).toBeEmpty();
  });

  test("se déconnecter prévient, puis efface la file et les données du téléphone", async ({ context, page, baseURL }) => {
    await ready(context, page, baseURL!);
    await context.setOffline(true);
    await plantOffline(page, "arbre jamais parti");
    await context.route("**/api/plantations", (route) => route.abort());
    await context.setOffline(false);

    await page.goto("/fr");
    await page.getByRole("button", { name: messages.fr.a11y.openMenu }).click();
    await page.getByRole("button", { name: account.logOut }).click();
    await expect(page.getByRole("alert").filter({ hasText: shown(account.unsent) })).toBeVisible();
    await page.getByRole("button", { name: account.leave }).click();

    await expect.poll(() => hasLocalDatabase(page)).toBe(false);
    expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("ptm")))).toEqual([]);
    expect(await page.evaluate(async () => (await caches.keys()).includes("ptm-reference"))).toBe(false);
    expect(await onServer()).toEqual([]);
  });

  test("une nouvelle version attend qu'on la demande, sans rien perdre de la saisie", async ({ context, page, baseURL }) => {
    await ready(context, page, baseURL!);
    await page.goto("/fr/planter");
    await choosePhoto(page);
    await next(page);
    await writePosition(page, "12,5555", "-16,5555");
    await page.evaluate(() => Object.assign(window, { sansRechargement: true }));

    const worker = "public/sw.js";
    const original = readFileSync(worker);
    try {
      writeFileSync(worker, Buffer.concat([original, Buffer.from(`\n// version ${Date.now()}\n`)]));
      await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());

      await expect(page.getByText(t.update.title)).toBeVisible();
      await expectAccessible(page);
      await expect(page.getByLabel(plant.position.latitude)).toHaveValue("12,5555");
      expect(await page.evaluate(() => "sansRechargement" in window)).toBe(true);

      await page.getByRole("button", { name: t.update.button }).click();

      await page.waitForFunction(() => !("sansRechargement" in window));
      await expect(page.getByLabel(plant.position.latitude)).toHaveValue("12,5555");
      await expect(page.getByText(t.update.title)).toHaveCount(0);
    } finally {
      writeFileSync(worker, original);
    }
  });
});
