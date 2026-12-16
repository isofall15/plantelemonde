// L'assistant « Planter un arbre » sur le build de production, avec la base locale : ce que les
// tests unitaires ne voient pas, c'est le vrai navigateur (compression, worker, géolocalisation,
// stockage de session, coupures de réseau).
import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";
import { expect as baseExpect, test, type BrowserContext, type Page } from "@playwright/test";
import sharp from "sharp";

import { messages } from "./helpers/pages";
import { localSupabase, sessionCookies, temporaryAccount } from "./helpers/session";

// Compression dans le navigateur, puis ré-encodage sur le serveur : sur une machine chargée,
// ces attentes dépassent largement les 5 s par défaut.
const expect = baseExpect.configure({ timeout: 30_000 });

const t = messages.fr.plant;
const URL_PATH = "/fr/planter";

// Kafountine : 12° 55′ 24″ N, 16° 44′ 35″ O. La position du téléphone et celle de la photo.
const kafountine = { latitude: 12.9234, longitude: -16.7432, accuracy: 12 };
const gpsExif = {
  IFD0: { Make: "AppareilDeTest" },
  IFD3: { GPSLatitudeRef: "N", GPSLatitude: "12/1 55/1 24/1", GPSLongitudeRef: "W", GPSLongitude: "16/1 44/1 35/1" },
};

function photoFile() {
  return sharp({
    create: {
      width: 2400,
      height: 1800,
      channels: 3,
      background: "#1e8232",
      noise: { type: "gaussian", mean: 120, sigma: 12 },
    },
  })
    .withExif(gpsExif)
    .jpeg({ quality: 95 })
    .toBuffer()
    .then((buffer) => ({ name: "arbre.jpg", mimeType: "image/jpeg", buffer }));
}

const heading = (page: Page, name: string) => page.getByRole("heading", { level: 2, name });
const confirmed = (page: Page) => expect(heading(page, t.done.title)).toBeVisible();
const button = (page: Page, name: string) => page.locator("main").getByRole("button", { name, exact: true });
const next = (page: Page) => button(page, t.next).click();
const back = (page: Page) => button(page, t.back).click();

async function choosePhoto(page: Page) {
  await page.locator('input[type="file"]:not([capture])').setInputFiles(await photoFile());
  await expect(page.getByRole("img", { name: t.photo.alt })).toBeVisible({ timeout: 30_000 });
}

async function writePosition(page: Page, latitude: string, longitude: string) {
  const manual = page.locator("details");
  if ((await manual.getAttribute("open")) === null) await page.getByText(t.position.manual).click();
  await page.getByLabel(t.position.latitude).fill(latitude);
  await page.getByLabel(t.position.longitude).fill(longitude);
}

async function chooseBaobab(page: Page) {
  await page.getByLabel(t.tree.search).fill("baob");
  await page.getByText("Baobab", { exact: true }).click();
}

/** De la première étape au récapitulatif, avec une position écrite à la main. */
async function reachSummary(page: Page, latitude = "12,9234", longitude = "-16,7432") {
  await page.goto(URL_PATH);
  await choosePhoto(page);
  await next(page);
  await writePosition(page, latitude, longitude);
  await next(page);
  await chooseBaobab(page);
  await next(page);
  await expect(page.getByLabel(t.place.country)).toHaveValue("SN");
  await next(page);
  await expect(heading(page, t.details.title)).toBeVisible();
  await next(page);
  await expect(heading(page, t.summary.title)).toBeVisible();
}

/** Ce que chaque écran doit tenir sur un téléphone : largeur, grands boutons, accessibilité. */
async function expectSoundScreen(page: Page, buttons: readonly string[]) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  for (const name of buttons) {
    const control = page
      .locator("main")
      .getByRole("button", { name, exact: true })
      .or(page.locator("main").getByRole("link", { name, exact: true }));
    const box = await control.boundingBox();
    expect(box?.height, name).toBeGreaterThanOrEqual(56);
    // Amené à l'écran, c'est bien lui que le pouce touche : ni la barre du bas, ni rien d'autre.
    await control.click({ trial: true });
  }

  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations.map(({ id, help, nodes }) => ({ id, help, targets: nodes.map(({ target }) => target) }))).toEqual([]);
}

/** Les déclarations du compte connecté dans ce contexte. */
async function declared(context: BrowserContext) {
  const response = await context.request.get("/api/plantations");
  expect(response.status()).toBe(200);
  return ((await response.json()) as { data: { items: { id: string; status: string }[] } }).data.items;
}

test.describe("planter un arbre", () => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");
  // L'un après l'autre : chaque test décode et encode des photos de plusieurs mégapixels.
  test.describe.configure({ mode: "default", timeout: 120_000 });

  test.beforeEach(async ({ context, page }, testInfo) => {
    // Le parcours est pensé pour un téléphone de 375 px ; les autres tailles passent base-pages.
    test.skip(testInfo.project.name !== "mobile", "parcours joué sur téléphone");
    const octet = () => Math.floor(Math.random() * 250) + 1;
    await context.setExtraHTTPHeaders({ "x-vercel-forwarded-for": `10.${octet()}.${octet()}.${octet()}` });
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test.describe("sans envoi", () => {
    test.beforeEach(async ({ context, baseURL }, testInfo) => {
      if (testInfo.project.name !== "mobile") return;
      await context.addCookies(await sessionCookies("user", baseURL!));
    });

    test("la première étape demande une photo", async ({ page }) => {
      await page.goto(URL_PATH);
      await expect(heading(page, t.photo.title)).toBeVisible();
      await next(page);
      await expect(page.getByText(t.errors.photoRequired)).toBeVisible();
      await expect(heading(page, t.photo.title)).toBeVisible();
    });

    test("un fichier qui n'est pas une photo est refusé", async ({ page }) => {
      await page.goto(URL_PATH);
      await page
        .locator('input[type="file"]:not([capture])')
        .setInputFiles({ name: "notes.jpg", mimeType: "image/jpeg", buffer: Buffer.from("pas une image") });
      await expect(page.getByText(t.errors.photoUnreadable)).toBeVisible();
      await next(page);
      await expect(heading(page, t.photo.title)).toBeVisible();
    });

    test("une photo trop lourde est refusée sans être ouverte", async ({ page }) => {
      await page.goto(URL_PATH);
      await page
        .locator('input[type="file"]:not([capture])')
        .setInputFiles({ name: "enorme.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(26 * 1024 * 1024) });
      await expect(page.getByText(t.errors.photoTooHeavy)).toBeVisible();
    });

    test("la photo est réduite à 1280 px et sous 300 ko, hors du fil principal", async ({ page }) => {
      const worker = page.waitForEvent("worker");
      await page.goto(URL_PATH);
      await choosePhoto(page);
      await worker;

      const image = page.getByRole("img", { name: t.photo.alt });
      const size = await image.evaluate(async (node: HTMLImageElement) => {
        await node.decode();
        const blob = await new Promise<Blob>((resolve, reject) => {
          const request = new XMLHttpRequest();
          request.open("GET", node.src);
          request.responseType = "blob";
          request.onload = () => resolve(request.response as Blob);
          request.onerror = () => reject(new Error("photo illisible"));
          request.send();
        }).catch(() => null);
        return { width: node.naturalWidth, height: node.naturalHeight, bytes: blob?.size ?? null };
      });
      expect(size).toMatchObject({ width: 1280, height: 960 });
      await expect(page.locator("figcaption")).toContainText(/Avant.*Après/);
      const after = await page.locator("figcaption").innerText();
      const kilobytes = Number(/Après\s*:\s*(\d+)\s*ko/.exec(after)?.[1]);
      expect(kilobytes, after).toBeGreaterThan(0);
      expect(kilobytes, after).toBeLessThanOrEqual(300);
    });

    test("position refusée : l'explication s'affiche et la saisie à la main suffit", async ({ page }) => {
      await page.goto(URL_PATH);
      await choosePhoto(page);
      await next(page);

      await button(page, t.position.use).click();
      await expect(page.getByText(t.position.denied)).toBeVisible();
      await expect(page.locator("details")).toHaveAttribute("open", "");

      await writePosition(page, "12,9234", "-16,7432");
      await next(page);
      await expect(heading(page, t.tree.title)).toBeVisible();
    });

    test("des coordonnées impossibles sont refusées, champ par champ", async ({ page }) => {
      await page.goto(URL_PATH);
      await choosePhoto(page);
      await next(page);

      await next(page);
      await expect(page.getByText(t.errors.positionRequired)).toBeVisible();

      await writePosition(page, "123", "nord");
      await next(page);
      await expect(page.getByText(t.errors.latitude)).toBeVisible();
      await expect(page.getByText(t.errors.longitude)).toBeVisible();
      await expect(heading(page, t.position.title)).toBeVisible();

      await writePosition(page, "12.9234", "-16.7432");
      await next(page);
      await expect(heading(page, t.tree.title)).toBeVisible();
    });

    test("recharger la page au milieu ne fait rien perdre", async ({ page }) => {
      await page.goto(URL_PATH);
      await choosePhoto(page);
      await next(page);
      await writePosition(page, "12,9234", "-16,7432");
      await next(page);
      await chooseBaobab(page);
      await next(page);
      await expect(page.getByLabel(t.place.country)).toHaveValue("SN");
      await page.getByLabel(t.place.city).fill("Kafountine");

      await page.reload();

      await expect(heading(page, t.place.title)).toBeVisible();
      await expect(page.getByLabel(t.place.city)).toHaveValue("Kafountine");
      await back(page);
      await expect(page.getByRole("radio", { name: "Baobab" })).toBeChecked();
      await back(page);
      await page.getByText(t.position.manual).click();
      await expect(page.getByLabel(t.position.latitude)).toHaveValue("12,9234");
      await back(page);
      await expect(page.getByRole("img", { name: t.photo.alt })).toBeVisible();
    });
  });

  // Ces tests créent un arbre : compte jetable, et ni arbre ni fichier ne restent derrière eux.
  test.describe("avec envoi", () => {
    let remove: (() => Promise<void>) | null = null;

    test.beforeEach(async ({ context, baseURL }, testInfo) => {
      if (testInfo.project.name !== "mobile") return;
      const account = await temporaryAccount(baseURL!);
      remove = account.remove;
      await context.addCookies(account.cookies);
    });

    test.afterEach(async ({ context, baseURL, page }) => {
      if (!remove) return;
      try {
        await page.unrouteAll({ behavior: "ignoreErrors" });
        await context.setOffline(false);
        for (const { id } of await declared(context)) {
          await context.request.delete(`/api/plantations/${id}`, { headers: { origin: baseURL! } });
        }
      } finally {
        await remove();
        remove = null;
      }
    });

    test("parcours complet, de la photo à la confirmation", async ({ page, context, baseURL }) => {
      await context.grantPermissions(["geolocation"], { origin: baseURL! });
      await context.setGeolocation(kafountine);

      await page.goto(URL_PATH);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(messages.fr.pages.plant.title);
      await choosePhoto(page);
      await expectSoundScreen(page, [t.back, t.next]);
      await next(page);

      await expect(heading(page, t.position.title)).toBeFocused();
      await expect(page.getByText(t.position.permission)).toBeVisible();
      await expectSoundScreen(page, [t.back, t.next, t.position.use]);
      await button(page, t.position.use).click();
      await expect(page.getByText(t.position.found)).toBeVisible();
      await expect(page.getByText(/Précise à 12\s?m environ/)).toBeVisible();
      await next(page);

      await expect(page.getByRole("radio", { name: "Baobab" })).toBeVisible();
      await expectSoundScreen(page, [t.back, t.next]);
      await chooseBaobab(page);
      await next(page);

      // Pays proposé d'après la position, continent déduit du pays.
      await expect(page.getByLabel(t.place.country)).toHaveValue("SN");
      await expect(page.getByText(t.place.continent.replace("{name}", "Afrique"))).toBeVisible();
      await expectSoundScreen(page, [t.back, t.next]);
      await page.getByLabel(t.place.city).fill("Kafountine");
      await next(page);

      await expect(heading(page, t.details.title)).toBeVisible();
      await expect(page.getByLabel(t.details.date)).not.toHaveValue("");
      await page.getByLabel(t.details.message).fill("Pour mes enfants.");
      await expectSoundScreen(page, [t.back, t.next]);
      await next(page);

      await expect(heading(page, t.summary.title)).toBeVisible();
      const summary = page.locator("main");
      for (const value of ["Baobab", "Kafountine", "Sénégal", "Pour mes enfants.", "Awa Diatta", "12,9234"]) {
        await expect(summary).toContainText(value);
      }
      await expectSoundScreen(page, [t.back, t.summary.submit]);
      await button(page, t.summary.submit).click();

      await confirmed(page);
      await expect(page.getByText(t.done.pending)).toBeVisible();
      await expect(page.getByText(t.done.counted)).toBeVisible();
      await expect(page.getByRole("link", { name: t.done.list })).toHaveAttribute("href", "/fr/dashboard");
      await expectSoundScreen(page, [t.done.again, t.done.list]);

      const id = await page.getByTestId("plantation-id").innerText();
      expect(await declared(context)).toMatchObject([{ id, status: "pending" }]);
      // Le brouillon ne survit pas à un envoi réussi.
      expect(await page.evaluate(() => Object.keys(window.sessionStorage).filter((key) => key.startsWith("ptm:plant:")))).toEqual([]);

      await button(page, t.done.again).click();
      await expect(heading(page, t.photo.title)).toBeVisible();
      await expect(page.getByRole("img", { name: t.photo.alt })).toBeHidden();
    });

    test("deux appuis sur « Planter » ne font qu'un arbre", async ({ page, context }) => {
      await reachSummary(page);

      let posts = 0;
      await page.route("**/api/plantations", async (route) => {
        if (route.request().method() !== "POST") return route.continue();
        posts++;
        await new Promise((done) => setTimeout(done, 800));
        return route.continue();
      });

      await button(page, t.summary.submit).dblclick();

      await confirmed(page);
      expect(posts).toBe(1);
      expect(await declared(context)).toHaveLength(1);
    });

    test("réseau coupé, puis réponse perdue : la saisie reste et l'arbre n'est créé qu'une fois", async ({
      page,
      context,
    }) => {
      // Position déclarée à Dakar, loin de celle inscrite dans la photo.
      await reachSummary(page, "14,7167", "-17,4677");

      await context.setOffline(true);
      await button(page, t.summary.submit).click();
      await expect(page.getByText(t.failure.network)).toBeVisible();
      await expect(page.locator("main")).toContainText("Baobab");
      await expect(page.locator("main")).toContainText("14,7167");
      await context.setOffline(false);
      expect(await declared(context)).toEqual([]);

      // Le serveur reçoit l'arbre, mais sa réponse n'arrive jamais.
      let lost: string | null = null;
      await page.route("**/api/plantations", async (route) => {
        if (route.request().method() !== "POST" || lost) return route.continue();
        const response = await route.fetch();
        lost = ((await response.json()) as { data: { id: string } }).data.id;
        return route.abort("connectionreset");
      });
      await button(page, t.summary.submit).click();
      await expect.poll(() => lost).not.toBeNull();
      await expect(page.getByText(t.failure.network)).toBeVisible();

      await button(page, t.summary.submit).click();
      await confirmed(page);
      await expect(page.getByTestId("plantation-id")).toHaveText(lost!);
      expect(await declared(context)).toHaveLength(1);

      // La compression efface l'EXIF : la position de la photo, lue avant, arrive quand même à la modération.
      const { url, serviceRoleKey } = localSupabase()!;
      const { data } = await createClient(url, serviceRoleKey, { auth: { persistSession: false } })
        .from("plantations")
        .select("review_reasons")
        .eq("id", lost!)
        .single<{ review_reasons: string[] }>();
      expect(data?.review_reasons).toContain("photo_location_mismatch");
    });
  });
});

test("un visiteur est envoyé à la connexion, avec le chemin du retour", async ({ page }) => {
  await page.goto(URL_PATH);
  await expect(page).toHaveURL(/\/fr\/connexion\?next=%2Ffr%2Fplanter$/);
});
