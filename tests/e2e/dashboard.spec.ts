// L'espace personnel sur le build de production, avec la base locale. Chaque test a son compte,
// qu'il peut changer ou supprimer : les comptes du seed ne sont pas touchés.
import { randomUUID } from "node:crypto";

import { expect as baseExpect, test, type BrowserContext, type Page } from "@playwright/test";
import sharp from "sharp";

import { messages } from "./helpers/pages";
import { expectSoundScreen } from "./helpers/screens";
import { localSupabase, temporaryAccount, trustedClient } from "./helpers/session";
import { discard, filesUnder, plantFor, type Account, type TreeStatus } from "./helpers/trees";

// Pages rendues à chaque requête et photos ré-encodées : large sur une machine chargée.
const expect = baseExpect.configure({ timeout: 30_000 });

const t = messages.fr.dashboard;
const plant = messages.fr.plant;
const auth = messages.fr.auth;

const HOME = "/fr/dashboard";
const TREES = "/fr/dashboard/plantations";
const SETTINGS = "/fr/dashboard/parametres";

async function photoFile(background: string) {
  const buffer = await sharp({ create: { width: 1600, height: 1200, channels: 3, background } })
    .jpeg()
    .toBuffer();
  return { name: "photo.jpg", mimeType: "image/jpeg", buffer };
}

async function open(page: Page, path: string) {
  await page.goto(path);
  // Les formulaires sont des îlots : on attend que leurs scripts soient là.
  await page.waitForLoadState("networkidle");
}

const main = (page: Page) => page.locator("main");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const link = (page: Page, name: string) => main(page).getByRole("link", { name, exact: true });
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const cards = (page: Page) => main(page).locator('a[href*="/dashboard/plantations/"]');

async function logIn(page: Page, email: string, password: string) {
  await field(page, auth.fields.email).fill(email);
  await field(page, auth.fields.password).fill(password);
  await button(page, auth.logIn.submit).click();
}

const ownAddress = async (context: BrowserContext) => {
  const octet = () => Math.floor(Math.random() * 250) + 1;
  await context.setExtraHTTPHeaders({ "x-vercel-forwarded-for": `10.${octet()}.${octet()}.${octet()}` });
};

test.describe("espace personnel", () => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");
  test.describe.configure({ mode: "default", timeout: 120_000 });

  test.beforeEach(async ({ context, page }, testInfo) => {
    // Pensé pour un téléphone de 375 px ; les autres tailles passent base-pages et links.
    test.skip(testInfo.project.name !== "mobile", "parcours joué sur téléphone");
    await ownAddress(context);
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test.describe("sans session", () => {
    for (const path of [HOME, TREES, `${TREES}/${randomUUID()}`, `${TREES}/${randomUUID()}/corriger`, SETTINGS, "/en/dashboard/settings"]) {
      test(`${path.replace(/[0-9a-f-]{36}/, ":id")} renvoie à la connexion`, async ({ page }) => {
        await page.goto(path);
        await expect(page).toHaveURL(/\/(?:fr\/connexion|en\/login)\?next=/);
      });
    }
  });

  test.describe("connecté", () => {
    let account: Account;

    test.beforeEach(async ({ context, baseURL }, testInfo) => {
      if (testInfo.project.name !== "mobile") return;
      account = await temporaryAccount(baseURL!);
      await context.addCookies(account.cookies);
    });

    test.afterEach(async ({}, testInfo) => {
      if (testInfo.project.name !== "mobile" || !account) return;
      await discard(account);
    });

    // Cinq entrées doivent tenir jusque sur les plus petits téléphones, dans les deux langues :
    // un libellé qui sort de sa case serre ses voisins sans faire défiler la page.
    for (const width of [320, 375]) {
      test(`le menu de l'espace tient dans ses cases sur un écran de ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 812 });

        for (const [locale, path] of [["fr", HOME], ["en", "/en/dashboard"]] as const) {
          await open(page, path);
          const entries = page.getByRole("navigation", { name: messages[locale].dashboard.nav.label }).locator("li");
          await expect(entries).toHaveCount(5);

          const overflowing = await entries.evaluateAll((items) =>
            items
              .filter((item) => {
                const entry = item.firstElementChild as HTMLElement;
                const tooWide = entry.getBoundingClientRect().width > item.getBoundingClientRect().width + 0.5;
                return tooWide || entry.scrollWidth > entry.clientWidth;
              })
              .map((item) => item.textContent),
          );
          expect(overflowing, `${path} à ${width} px`).toEqual([]);
        }
      });
    }

    test("l'accueil salue la personne et lui propose de planter son premier arbre", async ({ page }) => {
      await open(page, HOME);

      await expect(page.getByRole("heading", { level: 1 })).toHaveText(messages.fr.pages.dashboard.title);
      await expect(main(page).getByText(t.overview.greeting.replace("{name}", "Awa"))).toBeVisible();
      await expect(main(page).getByText(t.overview.emptyTitle)).toBeVisible();
      await expect(main(page).getByText(t.notifications.empty)).toBeVisible();

      const call = link(page, t.overview.plant);
      expect((await call.boundingBox())?.height).toBeGreaterThanOrEqual(64);
      await expectSoundScreen(page);

      await call.click();
      await expect(page).toHaveURL(/\/fr\/planter$/);
    });

    test("l'accueil compte les arbres par état, et chaque compteur ouvre la liste filtrée", async ({ page }) => {
      await plantFor(account.id, { status: "approved", minutesAgo: 40, photo: true });
      await plantFor(account.id, { status: "approved", minutesAgo: 30, photo: true });
      await plantFor(account.id, { status: "rejected", minutesAgo: 20 });
      await plantFor(account.id, { status: "pending", minutesAgo: 10, photo: true });
      await open(page, HOME);

      const count = (status: TreeStatus) => main(page).locator(`[data-status="${status}"] [data-count]`);
      await expect(count("approved")).toHaveText("2");
      await expect(count("pending")).toHaveText("1");
      await expect(count("rejected")).toHaveText("1");
      await expect(main(page).locator('[data-status="flagged"]')).toHaveCount(0);
      await expect(cards(page)).toHaveCount(3);
      await expectSoundScreen(page);

      await main(page).locator('[data-status="approved"]').click();
      await expect(page).toHaveURL(/\/fr\/dashboard\/plantations\?statut=approved$/);
      await expect(cards(page)).toHaveCount(2);
    });

    test("mes arbres se lisent page par page, et se filtrent par état", async ({ page }) => {
      await Promise.all(Array.from({ length: 21 }, (_, index) => plantFor(account.id, { minutesAgo: index + 10 })));
      await plantFor(account.id, { status: "rejected", city: "Diannah", minutesAgo: 120 });
      await open(page, TREES);

      await expect(cards(page)).toHaveCount(20);
      await expect(link(page, t.trees.first)).toHaveCount(0);

      await link(page, t.trees.next).click();
      await expect(page).toHaveURL(/suite=/);
      await expect(cards(page)).toHaveCount(2);
      await expect(link(page, t.trees.next)).toHaveCount(0);

      await link(page, t.trees.first).click();
      await expect(cards(page)).toHaveCount(20);

      const filters = page.getByRole("navigation", { name: t.trees.filters });
      await filters.getByRole("link", { name: t.counts.rejected, exact: true }).click();
      await expect(page).toHaveURL(/statut=rejected/);
      await expect(cards(page)).toHaveCount(1);
      await expect(cards(page)).toContainText("Diannah");
      await expect(cards(page)).toContainText(t.status.rejected);

      await filters.getByRole("link", { name: t.counts.approved, exact: true }).click();
      await expect(main(page).getByText(t.trees.emptyFilteredTitle)).toBeVisible();
      await link(page, t.trees.showAll).click();
      await expect(cards(page)).toHaveCount(20);
    });

    test("corriger et renvoyer un arbre : le motif est montré, la ville et la photo changent", async ({ page }) => {
      const id = await plantFor(account.id, {
        status: "rejected",
        correction: true,
        note: "Écrivez le nom du village, et reprenez la photo de plus loin.",
        photo: true,
        message: "Devant l’école",
      });
      await open(page, `${TREES}/${id}`);

      await expect(main(page).getByText(t.status.correction, { exact: true })).toBeVisible();
      await expect(main(page).getByText(t.tree.correctionTitle)).toBeVisible();
      await expect(main(page).getByText("Écrivez le nom du village")).toBeVisible();
      await expectSoundScreen(page);

      await link(page, t.tree.revise).click();
      await expect(page.getByRole("heading", { level: 2, name: plant.revise.title })).toBeVisible();
      await expect(main(page).getByText("Écrivez le nom du village")).toBeVisible();
      await expect(main(page).getByText("Kafountine")).toBeVisible();
      await expect(main(page).getByText("Devant l’école")).toBeVisible();
      await expectSoundScreen(page);

      const edit = (item: string) => button(page, plant.summary.edit.replace("{item}", item)).click();

      await edit(plant.summary.place);
      await expect(page.getByLabel(plant.place.country)).toHaveValue("SN");
      await page.getByLabel(plant.place.city).fill("Diannah");
      await button(page, plant.next).click();
      await expect(page.getByRole("heading", { level: 2, name: plant.revise.title })).toBeVisible();

      await edit(plant.summary.photo);
      await page.locator('input[type="file"]:not([capture])').setInputFiles(await photoFile("#7a3b12"));
      await expect(page.locator("figcaption")).toBeVisible();
      await button(page, plant.next).click();

      await button(page, plant.revise.submit).click();
      await expect(page).toHaveURL(new RegExp(`${id}\\?etat=renvoye$`));
      await expect(main(page).getByText(t.tree.resent)).toBeVisible();
      await expect(main(page).getByText(t.status.pending, { exact: true })).toBeVisible();
      await expect(main(page).getByText("Diannah, Sénégal")).toBeVisible();

      const { data } = await trustedClient()
        .from("plantations")
        .select("status, city, message, correction_requested_at")
        .eq("id", id)
        .single();
      expect(data).toEqual({ status: "pending", city: "Diannah", message: "Devant l’école", correction_requested_at: null });
    });

    test("supprimer un arbre demande une confirmation", async ({ page }) => {
      const id = await plantFor(account.id, { photo: true });
      await open(page, `${TREES}/${id}`);

      await button(page, t.tree.delete).click();
      const dialog = page.getByRole("dialog", { name: t.tree.deleteTitle });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(t.tree.deleteDescription);

      await dialog.getByRole("button", { name: t.cancel, exact: true }).click();
      await expect(dialog).toBeHidden();
      const kept = await trustedClient().from("plantations").select("id").eq("id", id);
      expect(kept.data).toHaveLength(1);

      await button(page, t.tree.delete).click();
      await dialog.getByRole("button", { name: t.tree.deleteConfirm, exact: true }).click();
      await expect(page).toHaveURL(/\/fr\/dashboard\/plantations\?etat=supprime$/);
      await expect(main(page).getByText(t.trees.deleted)).toBeVisible();
      await expect(main(page).getByText(t.trees.emptyTitle)).toBeVisible();

      const gone = await trustedClient().from("plantations").select("id").eq("id", id);
      expect(gone.data).toEqual([]);
    });

    test("un arbre approuvé ne se corrige pas et ne se supprime pas", async ({ page }) => {
      const id = await plantFor(account.id, { status: "approved", photo: true });
      await open(page, `${TREES}/${id}`);

      await expect(main(page).getByText(t.tree.approvedTitle)).toBeVisible();
      await expect(link(page, t.tree.revise)).toHaveCount(0);
      await expect(button(page, t.tree.delete)).toHaveCount(0);

      await page.goto(`${TREES}/${id}/corriger`);
      await expect(page).toHaveURL(new RegExp(`${TREES}/${id}$`));
    });

    test("l'arbre d'une autre personne est introuvable, fiche comme correction", async ({ page, baseURL }) => {
      const other = await temporaryAccount(baseURL!);
      try {
        const id = await plantFor(other.id, { status: "rejected", message: "Le secret d’Ousmane" });
        for (const path of [`${TREES}/${id}`, `${TREES}/${id}/corriger`]) {
          await page.goto(path);
          await expect(page.getByRole("heading", { level: 1 })).toHaveText(messages.fr.errors.notFoundTitle);
          expect(await page.content()).not.toContain("Le secret d’Ousmane");
        }
      } finally {
        await discard(other);
      }
    });

    test("les nouvelles de la modération se marquent comme lues", async ({ page }) => {
      const id = await plantFor(account.id, { status: "approved" });
      const { error } = await trustedClient()
        .from("notifications")
        .insert([
          { user_id: account.id, type: "plantation.approved", payload: { plantation_id: id } },
          { user_id: account.id, type: "plantation.correction_requested", payload: { plantation_id: id } },
          { user_id: account.id, type: "plantation.rejected", payload: { plantation_id: id } },
        ]);
      expect(error).toBeNull();
      await open(page, HOME);

      const news = page.getByRole("region", { name: t.notifications.title });
      await expect(news.getByText("3 nouvelles")).toBeVisible();
      await expectSoundScreen(page);

      await news.getByRole("button", { name: t.notifications.markRead, exact: true }).first().click();
      await expect(news.getByText("2 nouvelles")).toBeVisible();

      await news.getByRole("button", { name: t.notifications.markAllRead, exact: true }).click();
      await expect(news.getByRole("button", { name: t.notifications.markRead, exact: true })).toHaveCount(0);

      await open(page, HOME);
      await expect(news.locator('li[data-read="true"]')).toHaveCount(3);

      await news.getByRole("link", { name: t.notifications.see, exact: true }).first().click();
      await expect(page).toHaveURL(new RegExp(`${TREES}/${id}$`));
    });

    test("modifier son profil", async ({ page }) => {
      await open(page, SETTINGS);
      await expect(field(page, auth.fields.firstName)).toHaveValue("Awa");
      await expectSoundScreen(page);

      await field(page, auth.fields.firstName).fill("Ndèye Fatou");
      await field(page, t.profile.city).fill("Diannah");
      await field(page, t.profile.country).selectOption("SN");
      await field(page, t.profile.bio).fill("Je plante des manguiers.");
      await button(page, t.profile.save).click();

      await expect(page).toHaveURL(/\/fr\/dashboard\/parametres\?etat=enregistre$/);
      await expect(main(page).getByText(t.settings.saved)).toBeVisible();
      await open(page, SETTINGS);
      await expect(field(page, auth.fields.firstName)).toHaveValue("Ndèye Fatou");
      await expect(field(page, t.profile.city)).toHaveValue("Diannah");
      await expect(field(page, t.profile.country)).toHaveValue("SN");
      await expect(field(page, t.profile.bio)).toHaveValue("Je plante des manguiers.");

      await open(page, HOME);
      await expect(main(page).getByText(t.overview.greeting.replace("{name}", "Ndèye Fatou"))).toBeVisible();
    });

    test("choisir l'anglais comme langue ramène aux réglages en anglais", async ({ page }) => {
      await open(page, SETTINGS);

      await field(page, t.profile.language).selectOption("en");
      await button(page, t.profile.save).click();

      await expect(page).toHaveURL(/\/en\/dashboard\/settings\?etat=enregistre$/);
      await expect(main(page).getByText(messages.en.dashboard.settings.saved)).toBeVisible();
    });

    test("un nom avec des chiffres n'est pas envoyé", async ({ page }) => {
      await open(page, SETTINGS);

      await field(page, auth.fields.lastName).fill("Diatta 123");
      await button(page, t.profile.save).click();

      await expect(main(page).getByText(auth.validation.nameInvalid)).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${SETTINGS}$`));
    });

    test("ajouter une photo de profil, puis la retirer", async ({ page }) => {
      await open(page, SETTINGS);

      await page.locator('input[type="file"]').setInputFiles(await photoFile("#1a7a4a"));
      await expect(main(page).getByText(t.avatar.saved)).toBeVisible();
      const image = main(page).getByRole("img", { name: t.avatar.alt });
      await expect(image).toHaveAttribute("src", /\/storage\/v1\/object\/public\/avatars\/.+\.webp$/);
      await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBe(256);
      expect(await filesUnder("avatars", account.id)).toHaveLength(1);

      await button(page, t.avatar.remove).click();
      await expect(main(page).getByText(t.avatar.removed)).toBeVisible();
      await expect(button(page, t.avatar.choose)).toBeVisible();
      expect(await filesUnder("avatars", account.id)).toEqual([]);
    });

    test("changer son mot de passe, puis entrer avec le nouveau", async ({ page, context }) => {
      const next = "Fromager2026";
      await open(page, SETTINGS);

      await field(page, t.password.current).fill("Mauvais2026");
      await field(page, t.password.new).fill(next);
      await field(page, t.password.confirm).fill(next);
      await button(page, t.password.submit).click();
      await expect(main(page).getByText(t.password.wrong)).toBeVisible();

      await field(page, t.password.current).fill(account.password);
      await button(page, t.password.submit).click();
      await expect(main(page).getByText(t.password.changed)).toBeVisible();
      await expect(field(page, t.password.current)).toHaveValue("");

      await context.clearCookies();
      await open(page, "/fr/connexion");
      await logIn(page, account.email, account.password);
      await expect(page.getByText(auth.errors.INVALID_CREDENTIALS)).toBeVisible();
      await logIn(page, account.email, next);
      await expect(page).toHaveURL(/\/fr\/dashboard$/);
    });

    test("se déconnecter de tous ses appareils", async ({ page, browser, baseURL }) => {
      // Un second téléphone, connecté au même compte.
      const elsewhere = await browser.newContext({ baseURL: baseURL! });
      try {
        await open(page, "/fr/connexion?next=%2Ffr%2Fdashboard");
        const other = await elsewhere.newPage();
        const octet = () => Math.floor(Math.random() * 250) + 1;
        await elsewhere.setExtraHTTPHeaders({ "x-vercel-forwarded-for": `10.${octet()}.${octet()}.${octet()}` });
        await open(other, "/fr/connexion");
        await logIn(other, account.email, account.password);
        await expect(other).toHaveURL(/\/fr\/dashboard$/);

        await open(page, SETTINGS);
        await button(page, t.devices.button).click();
        const dialog = page.getByRole("dialog", { name: t.devices.confirmTitle });
        await dialog.getByRole("button", { name: t.devices.confirm, exact: true }).click();

        await expect(page).toHaveURL(/\/fr\/connexion\?etat=deconnecte-partout$/);
        await expect(page.getByText(auth.logIn.loggedOutEverywhere)).toBeVisible();
        await other.goto(SETTINGS);
        await expect(other).toHaveURL(/\/fr\/connexion\?next=/);
      } finally {
        await elsewhere.close();
      }
    });

    test("supprimer son compte : le mot de passe est demandé, puis plus rien ne reste", async ({ page }) => {
      await plantFor(account.id, { photo: true });
      await open(page, SETTINGS);

      await button(page, t.account.button).click();
      const dialog = page.getByRole("dialog", { name: t.account.confirmTitle });
      await expect(dialog).toContainText(t.account.kept);
      await expectSoundScreen(page);

      await dialog.getByLabel(t.account.password, { exact: true }).fill("Mauvais2026");
      await dialog.getByRole("button", { name: t.account.confirm, exact: true }).click();
      await expect(dialog.getByText(t.account.wrong)).toBeVisible();
      expect((await trustedClient().auth.admin.getUserById(account.id)).data.user).not.toBeNull();

      await dialog.getByLabel(t.account.password, { exact: true }).fill(account.password);
      await dialog.getByRole("button", { name: t.account.confirm, exact: true }).click();

      await expect(page).toHaveURL(/\/fr\/connexion\?etat=compte-supprime$/);
      await expect(page.getByText(auth.logIn.accountDeleted)).toBeVisible();
      expect((await trustedClient().auth.admin.getUserById(account.id)).data.user).toBeNull();
      expect(await filesUnder("plantation-pending", account.id)).toEqual([]);

      await logIn(page, account.email, account.password);
      await expect(page.getByText(auth.errors.INVALID_CREDENTIALS)).toBeVisible();
    });
  });
});
