// L'administration sur le build de production, avec la base locale. Chaque test a ses comptes, et
// ses arbres dans un pays à lui : la file filtrée sur ce pays ne dépend pas des autres tests.
import { createClient } from "@supabase/supabase-js";
import { expect as baseExpect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

import { messages } from "./helpers/pages";
import { expectSoundScreen } from "./helpers/screens";
import { localSupabase, temporaryAccount, trustedClient } from "./helpers/session";
import { discard, plantFor, type Account } from "./helpers/trees";

// Pages rendues à chaque requête et photos signées : large sur une machine chargée.
const expect = baseExpect.configure({ timeout: 30_000 });

const t = messages.fr.admin;
const actions = t.review.actions;
const dashboard = messages.fr.dashboard;

const HOME = "/fr/admin";
const QUEUE = "/fr/admin/plantations";
const ACCOUNTS = "/fr/admin/utilisateurs";

async function open(page: Page, path: string) {
  await page.goto(path);
  // Les boutons sont des îlots : on attend que leurs scripts soient là.
  await page.waitForLoadState("networkidle");
}

const main = (page: Page) => page.locator("main");
const button = (page: Page, name: string) => main(page).getByRole("button", { name, exact: true });
const link = (page: Page, name: string) => main(page).getByRole("link", { name, exact: true });
const rows = (page: Page) => main(page).locator("[data-plantation]");
const sheetOf = (id: string) => new RegExp(`${QUEUE}/${id}(?:\\?|$)`);

const ownAddress = async (context: BrowserContext) => {
  const octet = () => Math.floor(Math.random() * 250) + 1;
  await context.setExtraHTTPHeaders({ "x-vercel-forwarded-for": `10.${octet()}.${octet()}.${octet()}` });
};

/** Le téléphone de quelqu'un d'autre, connecté avec son compte. */
async function phoneOf(browser: Browser, baseURL: string, account: Account) {
  const context = await browser.newContext({ baseURL, viewport: { width: 375, height: 812 }, reducedMotion: "reduce" });
  await ownAddress(context);
  await context.addCookies(account.cookies);
  return { context, page: await context.newPage() };
}

/** Ce que le public lit : le nombre d'arbres approuvés dans ce pays. */
async function approvedIn(country: string): Promise<number> {
  const supabase = localSupabase()!;
  const visitor = createClient(supabase.url, supabase.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await visitor.from("stats_by_country").select("approved_count").eq("country_code", country).maybeSingle();
  if (error) throw new Error(`Compteur public illisible : ${error.message}`);
  return Number(data?.approved_count ?? 0);
}

test.describe("administration", () => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");
  test.describe.configure({ mode: "default", timeout: 180_000 });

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

  test.beforeEach(async ({ context, page }, testInfo) => {
    // Pensé pour un téléphone de 375 px ; les autres tailles ont les captures visuelles.
    test.skip(testInfo.project.name !== "mobile", "parcours joué sur téléphone");
    await ownAddress(context);
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test.afterEach(async () => {
    for (const account of accounts.splice(0)) await discard(account);
  });

  test("la modération traite trois déclarations, et la personne qui a planté lit les trois réponses", async ({
    page,
    context,
    browser,
    baseURL,
  }) => {
    const country = "NR";
    const reason = "On ne voit pas l’arbre sur cette photo.";
    const message = "Reprenez la photo de plus loin, avec l’arbre en entier.";

    const planter = await make(baseURL!);
    const moderator = await make(baseURL!, "moderator");
    const first = await plantFor(planter.id, { country, city: "Yaren", photo: true, minutesAgo: 30 });
    const second = await plantFor(planter.id, { country, city: "Aiwo", photo: true, minutesAgo: 20 });
    const third = await plantFor(planter.id, { country, city: "Boe", photo: true, minutesAgo: 10 });
    const before = await approvedIn(country);

    await context.addCookies(moderator.cookies);
    await open(page, `${QUEUE}?pays=${country}`);

    await test.step("la file montre les trois, de la plus ancienne à la plus récente", async () => {
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.queue.title);
      await expect(rows(page)).toContainText(["Yaren", "Aiwo", "Boe"]);
      await expectSoundScreen(page);
    });

    await test.step("approuver la première : photo en grand, position exacte, retour à la file", async () => {
      await rows(page).first().click();
      await expect(page).toHaveURL(sheetOf(first));
      const photo = main(page).getByRole("img");
      await expect(photo).toHaveAttribute("src", /plantation-pending/);
      await expect.poll(() => photo.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBe(960);
      await expect(main(page).locator("[data-coordinates]")).toHaveText("12.923456, -16.743219");
      await page.waitForLoadState("networkidle");
      await expectSoundScreen(page);

      const approve = button(page, actions.approve);
      expect((await approve.boundingBox())?.height).toBeGreaterThanOrEqual(64);
      await approve.click();

      await expect(page).toHaveURL(/\/fr\/admin\/plantations\?pays=NR&fait=approve$/);
      await expect(main(page).getByText(t.queue.done.approve)).toBeVisible();
      await expect(rows(page)).toContainText(["Aiwo", "Boe"]);
      expect(await approvedIn(country)).toBe(before + 1);
    });

    await test.step("refuser la deuxième : le motif est exigé", async () => {
      await rows(page).first().click();
      await expect(page).toHaveURL(sheetOf(second));
      await page.waitForLoadState("networkidle");
      await button(page, actions.reject).click();

      const dialog = page.getByRole("dialog", { name: actions.rejectTitle });
      await dialog.getByRole("button", { name: actions.reject, exact: true }).click();
      await expect(dialog.getByText(t.errors.required)).toBeVisible();
      await expectSoundScreen(page);

      await dialog.getByLabel(actions.reasonLabel, { exact: true }).fill(reason);
      await dialog.getByRole("button", { name: actions.reject, exact: true }).click();

      await expect(page).toHaveURL(/fait=reject$/);
      await expect(rows(page)).toContainText(["Boe"]);
    });

    await test.step("demander une correction pour la troisième : la file est vide", async () => {
      await rows(page).first().click();
      await expect(page).toHaveURL(sheetOf(third));
      await page.waitForLoadState("networkidle");
      await button(page, actions.correction).click();

      const dialog = page.getByRole("dialog", { name: actions.correctionTitle });
      await dialog.getByLabel(actions.messageLabel, { exact: true }).fill(message);
      await dialog.getByRole("button", { name: actions.send, exact: true }).click();

      await expect(page).toHaveURL(/fait=request_correction$/);
      await expect(main(page).getByText(t.queue.emptyTitle)).toBeVisible();
    });

    await test.step("le compteur public n'a pris qu'un arbre", async () => {
      expect(await approvedIn(country)).toBe(before + 1);
    });

    await test.step("la personne qui a planté lit les trois décisions dans son espace", async () => {
      const phone = await phoneOf(browser, baseURL!, planter);
      try {
        await open(phone.page, "/fr/dashboard");
        const news = phone.page.getByRole("region", { name: dashboard.notifications.title });
        await expect(news.getByText(dashboard.notifications.approved)).toBeVisible();
        await expect(news.getByText(dashboard.notifications.rejected)).toBeVisible();
        await expect(news.getByText(dashboard.notifications.correction)).toBeVisible();

        await open(phone.page, `/fr/dashboard/plantations/${first}`);
        await expect(main(phone.page).getByText(dashboard.tree.approvedTitle)).toBeVisible();
        await open(phone.page, `/fr/dashboard/plantations/${second}`);
        await expect(main(phone.page).getByText(reason)).toBeVisible();
        await open(phone.page, `/fr/dashboard/plantations/${third}`);
        await expect(main(phone.page).getByText(dashboard.tree.correctionTitle)).toBeVisible();
        await expect(main(phone.page).getByText(message)).toBeVisible();
      } finally {
        await phone.context.close();
      }
    });
  });

  test("supprimer une publication demande un motif et une confirmation, et prévient la personne", async ({
    page,
    context,
    browser,
    baseURL,
  }) => {
    const country = "FM";
    const reason = "Cette photo a été prise sur Internet.";

    const planter = await make(baseURL!);
    const moderator = await make(baseURL!, "moderator");
    const id = await plantFor(planter.id, { country, status: "approved", photo: true });
    const before = await approvedIn(country);

    await context.addCookies(moderator.cookies);
    await open(page, `${QUEUE}/${id}?statut=approved&pays=${country}`);
    await button(page, actions.remove).click();

    const dialog = page.getByRole("dialog", { name: actions.removeTitle });
    const submit = dialog.getByRole("button", { name: actions.removeSubmit, exact: true });
    await submit.click();
    await expect(dialog.getByText(t.errors.required)).toBeVisible();

    await dialog.getByLabel(actions.reasonLabel, { exact: true }).fill(reason);
    await submit.click();
    await expect(dialog.getByText(t.errors.confirm)).toBeVisible();
    expect((await trustedClient().from("plantations").select("id").eq("id", id)).data).toHaveLength(1);

    await dialog.getByRole("checkbox", { name: actions.removeConfirm }).check();
    await submit.click();

    await test.step("le mot de passe est redemandé avant de supprimer", async () => {
      await expect(dialog.getByText(t.reauth.title)).toBeVisible();
      expect((await trustedClient().from("plantations").select("id").eq("id", id)).data).toHaveLength(1);
      await dialog.getByLabel(t.reauth.password, { exact: true }).fill(planter.password);
      await submit.click();
    });

    await expect(page).toHaveURL(/statut=approved&pays=FM&fait=remove$/);
    await expect(main(page).getByText(t.queue.done.remove)).toBeVisible();
    expect((await trustedClient().from("plantations").select("id").eq("id", id)).data).toEqual([]);
    expect(await approvedIn(country)).toBe(before - 1);

    const phone = await phoneOf(browser, baseURL!, planter);
    try {
      await open(phone.page, "/fr/dashboard");
      const news = phone.page.getByRole("region", { name: dashboard.notifications.title });
      await expect(news.getByText(dashboard.notifications.removed)).toBeVisible();
      await expect(news.getByText(reason)).toBeVisible();
    } finally {
      await phone.context.close();
    }
  });

  test("les flèches du clavier passent d'une déclaration à l'autre, dans la liste filtrée", async ({ page, context, baseURL }) => {
    const country = "WS";
    const planter = await make(baseURL!);
    const moderator = await make(baseURL!, "moderator");
    const older = await plantFor(planter.id, { country, minutesAgo: 30 });
    const newer = await plantFor(planter.id, { country, minutesAgo: 10 });

    await context.addCookies(moderator.cookies);
    await open(page, `${QUEUE}/${older}?pays=${country}`);
    await expect(main(page).locator('[data-neighbour="next"]')).toBeVisible();
    await expect(main(page).locator('[data-neighbour="previous"]')).toHaveCount(0);

    await page.keyboard.press("ArrowRight");
    await expect(page).toHaveURL(new RegExp(`${QUEUE}/${newer}\\?pays=WS$`));
    await expect(main(page).locator('[data-neighbour="previous"]')).toBeVisible();

    await page.keyboard.press("ArrowLeft");
    await expect(page).toHaveURL(new RegExp(`${QUEUE}/${older}\\?pays=WS$`));
  });

  test("la carte de contrôle ne demande rien à OpenStreetMap avant qu'on l'ouvre", async ({ page, context, baseURL }) => {
    const planter = await make(baseURL!);
    const moderator = await make(baseURL!, "moderator");
    const id = await plantFor(planter.id, { country: "TO" });

    const tiles: string[] = [];
    await page.route(/tile\.openstreetmap\.org/, (route) => {
      tiles.push(route.request().url());
      return route.fulfill({
        contentType: "image/png",
        body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkaPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"),
      });
    });

    await context.addCookies(moderator.cookies);
    await open(page, `${QUEUE}/${id}`);
    expect(tiles).toEqual([]);
    await expect(page.locator(".leaflet-container")).toHaveCount(0);

    await button(page, t.review.position.showMap).click();

    await expect(page.locator(".leaflet-container")).toBeVisible();
    await expect.poll(() => tiles.length).toBeGreaterThan(0);
  });

  test("la modération entre par son espace personnel, et ne voit pas les comptes", async ({ page, context, baseURL }) => {
    const moderator = await make(baseURL!, "moderator");
    await context.addCookies(moderator.cookies);

    await open(page, "/fr/dashboard");
    await link(page, dashboard.overview.admin).click();

    await expect(page).toHaveURL(/\/fr\/admin$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(messages.fr.pages.admin.title);
    await expect(main(page).locator('[data-status="pending"] [data-count]')).toBeVisible();
    const nav = page.getByRole("navigation", { name: t.nav.label, exact: true });
    // Tout ce qui se modère, et rien de ce qui touche aux comptes, aux contenus ou à l'argent.
    await expect(nav.getByRole("link")).toHaveText([
      t.nav.overview,
      t.nav.trees,
      t.nav.reports,
      t.nav.comments,
      t.nav.gallery,
      t.nav.shops,
      t.nav.products,
    ]);
    await expectSoundScreen(page);

    await page.goto(ACCOUNTS);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(messages.fr.errors.notFoundTitle);
  });

  test("une personne ordinaire ne trouve aucune page de l'administration", async ({ page, context, baseURL }) => {
    const person = await make(baseURL!);
    await context.addCookies(person.cookies);

    await open(page, "/fr/dashboard");
    await expect(link(page, dashboard.overview.admin)).toHaveCount(0);

    for (const path of [HOME, QUEUE, ACCOUNTS, `${ACCOUNTS}/${person.id}`, "/en/admin/trees"]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
    }
  });

  test("une personne suspendue en pleine session est déconnectée à sa prochaine action", async ({
    page,
    context,
    browser,
    baseURL,
  }) => {
    const admin = await make(baseURL!, "admin");
    const person = await make(baseURL!);
    const s = t.account.status;

    const phone = await phoneOf(browser, baseURL!, person);
    try {
      await open(phone.page, "/fr/dashboard");
      await expect(phone.page.getByRole("heading", { level: 1 })).toHaveText(messages.fr.pages.dashboard.title);

      await context.addCookies(admin.cookies);
      await open(page, ACCOUNTS);
      await expectSoundScreen(page);
      await main(page).getByLabel(t.accounts.searchLabel, { exact: true }).fill(person.email);
      await button(page, t.accounts.search).click();

      const found = main(page).locator("[data-account]");
      await expect(found).toHaveCount(1);
      await found.click();
      await expect(main(page).getByText(person.email)).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expectSoundScreen(page);

      await button(page, s.suspend).click();
      let dialog = page.getByRole("dialog", { name: s.suspendTitle });
      await dialog.getByLabel(s.reasonLabel, { exact: true }).fill("Faux arbres déclarés à répétition");
      await dialog.getByRole("button", { name: s.suspendSubmit, exact: true }).click();
      await expect(main(page).getByText(s.suspended)).toBeVisible();
      await expect(button(page, s.reactivate)).toBeVisible();

      await phone.page.goto("/fr/dashboard/plantations");
      await expect(phone.page).toHaveURL(/\/fr\/connexion\?next=/);

      await button(page, s.reactivate).click();
      dialog = page.getByRole("dialog", { name: s.reactivateTitle });
      await dialog.getByLabel(s.reasonLabel, { exact: true }).fill("Vérification faite");
      await dialog.getByRole("button", { name: s.reactivateSubmit, exact: true }).click();
      await expect(main(page).getByText(s.reactivated)).toBeVisible();
      await expect(button(page, s.suspend)).toBeVisible();
    } finally {
      await phone.context.close();
    }
  });

  test("une administration nomme un modérateur, et rien de plus haut", async ({ page, context, baseURL }) => {
    const admin = await make(baseURL!, "admin");
    const person = await make(baseURL!);
    const roles = t.account.roles;

    await context.addCookies(admin.cookies);
    await open(page, `${ACCOUNTS}/${person.id}`);

    const offered = main(page).locator("[data-role]");
    await expect(offered).toHaveCount(1);
    await expect(offered).toHaveAttribute("data-role", "moderator");

    await offered.getByRole("button", { name: roles.grant, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: roles.grantTitle.replace("{role}", roles.names.moderator) });
    await dialog.getByRole("button", { name: roles.confirm, exact: true }).click();
    // Changer un rôle demande de redonner son mot de passe.
    await dialog.getByLabel(t.reauth.password, { exact: true }).fill(admin.password);
    await dialog.getByRole("button", { name: roles.confirm, exact: true }).click();

    await expect(main(page).getByText(roles.granted)).toBeVisible();
    await expect(offered.getByRole("button", { name: roles.revoke, exact: true })).toBeVisible();
    const { data } = await trustedClient().from("user_roles").select("role").eq("user_id", person.id).eq("role", "moderator");
    expect(data).toHaveLength(1);
  });
});
