import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext } from "@playwright/test";

import { openHydrated } from "./helpers/i18n";

import en from "../../src/i18n/messages/en.json" with { type: "json" };
import fr from "../../src/i18n/messages/fr.json" with { type: "json" };

const pages = [
  { path: "/fr", locale: "fr", text: fr.home.slogan, switcher: fr.a11y.languageSwitcher },
  { path: "/en", locale: "en", text: en.home.slogan, switcher: en.a11y.languageSwitcher },
  { path: "/fr/a-propos", locale: "fr", text: fr.about.lead, switcher: fr.a11y.languageSwitcher },
  { path: "/en/about", locale: "en", text: en.about.lead, switcher: en.a11y.languageSwitcher },
];

test.describe("pages traduites", () => {
  for (const { path, locale, text, switcher } of pages) {
    test(`${path} s'affiche dans sa langue, avec lang et dir corrects`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });

      const response = await page.goto(path);

      expect(response?.status()).toBe(200);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
      await expect(page.getByText(text)).toBeVisible();
      await expect(page.getByRole("navigation", { name: switcher })).toBeVisible();
      // Aucune erreur, hydratation comprise.
      expect(errors).toEqual([]);
    });

    test(`${path} ne présente aucune violation axe`, async ({ page }) => {
      await page.goto(path);
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();

      expect(violations.map(({ id, help }) => ({ id, help }))).toEqual([]);
    });
  }

  test("les messages des autres pages ne sont pas envoyés au navigateur", async ({ request }) => {
    const html = await (await request.get("/fr")).text();

    expect(html).toContain(fr.home.slogan);
    expect(html).not.toContain(fr.about.lead);
  });
});

test.describe("URL localisées", () => {
  for (const [from, to] of [
    ["/en/a-propos", "/en/about"],
    ["/fr/about", "/fr/a-propos"],
    ["/en/carte", "/en/map"],
    ["/fr/map", "/fr/carte"],
    ["/en/connexion", "/en/login"],
    ["/en/mot-de-passe-oublie", "/en/forgot-password"],
    ["/en/a-propos?source=affiche", "/en/about?source=affiche"],
  ] as const) {
    test(`${from} redirige vers ${to}`, async ({ request, baseURL }) => {
      const response = await request.get(from, { maxRedirects: 0 });

      expect(response.status()).toBe(307);
      const location = new URL(response.headers().location ?? "", baseURL);
      expect(location.pathname + location.search).toBe(to);
    });
  }
});

test.describe("détection de la langue", () => {
  for (const [acceptLanguage, expected] of [
    ["fr-FR,fr;q=0.9", "/fr"],
    ["fr-SN", "/fr"],
    ["en-US,en;q=0.9", "/en"],
    ["en-GB,fr;q=0.5", "/en"],
    ["de-DE,de;q=0.9,en;q=0.5", "/en"],
    // Aucune langue servie : français, la langue par défaut.
    ["de-DE,de;q=0.9", "/fr"],
    ["ar", "/fr"],
  ] as const) {
    test(`Accept-Language « ${acceptLanguage} » mène à ${expected}`, async ({ request, baseURL }) => {
      const response = await request.get("/", {
        maxRedirects: 0,
        headers: { "accept-language": acceptLanguage },
      });

      expect(response.status()).toBe(307);
      expect(new URL(response.headers().location ?? "", baseURL).pathname).toBe(expected);
    });
  }

  for (const [cookie, acceptLanguage, expected] of [
    ["en", "fr-FR", "/en"],
    ["fr", "en-US", "/fr"],
    ["inconnue", "en-US", "/en"],
  ] as const) {
    test(`le cookie « ${cookie} », avec un navigateur en ${acceptLanguage}, mène à ${expected}`, async ({
      request,
      baseURL,
    }) => {
      const response = await request.get("/", {
        maxRedirects: 0,
        headers: { "accept-language": acceptLanguage, cookie: `NEXT_LOCALE=${cookie}` },
      });

      expect(new URL(response.headers().location ?? "", baseURL).pathname).toBe(expected);
    });
  }

  test.describe("dans le navigateur", () => {
    test.use({ locale: "en-GB" });

    test("la racine ouvre le site en anglais pour un navigateur en anglais", async ({ page }) => {
      await page.goto("/");

      await expect(page).toHaveURL(/\/en$/);
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
    });
  });

  test("l'arabe, non validé, n'est pas servi", async ({ request }) => {
    const response = await request.get("/ar");

    expect(response.status()).toBe(404);
  });
});

const localeCookie = async (context: BrowserContext) =>
  (await context.cookies()).find(({ name }) => name === "NEXT_LOCALE");

test.describe("changement de langue", () => {
  test.use({ locale: "fr-FR" });

  test("conserve la page, dans les deux sens", async ({ page }) => {
    await page.goto("/fr/a-propos");

    await page.getByRole("link", { name: "English" }).click();
    await expect(page).toHaveURL(/\/en\/about$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(en.about.title);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");

    await page.getByRole("link", { name: "Français" }).click();
    await expect(page).toHaveURL(/\/fr\/a-propos$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.about.title);
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  });

  test("conserve les paramètres de recherche, y compris répétés", async ({ page }) => {
    const search = "?source=affiche&espece=baobab&espece=manguier";
    await page.goto(`/fr/a-propos${search}`);

    const english = page.getByRole("link", { name: "English" });
    // Les paramètres sont ajoutés aux liens après l'hydratation.
    await expect(english).toHaveAttribute("href", `/en/about${search}`);
    await english.click();

    await expect(page).toHaveURL(new RegExp(`/en/about\\${search}$`));
    await expect(page.getByRole("link", { name: "Français" })).toHaveAttribute("href", `/fr/a-propos${search}`);
  });

  test("un toucher commencé pendant le chargement n'est pas perdu", async ({ page }) => {
    // Les scripts attendent : le doigt se pose sur le lien tel que le HTML le donne, comme sur une
    // connexion lente, et se relève une fois l'application démarrée.
    const scripts = { release: () => {} };
    const released = new Promise<void>((resolve) => (scripts.release = resolve));
    await page.route("**/_next/static/**/*.js", async (route) => {
      await released;
      await route.continue();
    });
    await page.goto("/fr/a-propos?source=test", { waitUntil: "commit" });

    const english = page.getByRole("link", { name: "English" });
    await english.hover();
    await page.mouse.down();
    scripts.release();
    // Les paramètres ajoutés au lien disent que l'application a démarré.
    await expect(english).toHaveAttribute("href", "/en/about?source=test");
    await page.mouse.up();

    await expect(page).toHaveURL(/\/en\/about\?source=test$/);
  });

  test("pose le cookie NEXT_LOCALE : SameSite=Lax, Secure, gardé un an", async ({ page, context }) => {
    await openHydrated(page, "/fr");
    // La langue affichée est celle du navigateur : il n'y a encore rien à mémoriser.
    expect(await context.cookies()).toEqual([]);

    await page.getByRole("link", { name: "English" }).click();
    await expect(page).toHaveURL(/\/en\?source=test$/);

    await expect.poll(() => localeCookie(context)).toMatchObject({
      value: "en",
      path: "/",
      sameSite: "Lax",
      secure: true,
    });
    const days = ((await localeCookie(context))!.expires - Date.now() / 1000) / 86_400;
    expect(days).toBeGreaterThan(360);
    expect(days).toBeLessThanOrEqual(366);

    // Rien d'autre n'est déposé, et le cookie ne contient que le code de la langue.
    expect((await context.cookies()).map(({ name, value }) => `${name}=${value}`)).toEqual(["NEXT_LOCALE=en"]);
  });

  test("le choix est retrouvé à la visite suivante", async ({ page, context }) => {
    await page.goto("/fr");
    await page.getByRole("link", { name: "English" }).click();
    await expect(page).toHaveURL(/\/en$/);
    await expect.poll(async () => (await localeCookie(context))?.value).toBe("en");

    await page.goto("/");
    await expect(page).toHaveURL(/\/en$/);

    await page.getByRole("link", { name: "Français" }).click();
    await expect(page).toHaveURL(/\/fr$/);
    await expect.poll(async () => (await localeCookie(context))?.value).toBe("fr");

    await page.goto("/");
    await expect(page).toHaveURL(/\/fr$/);
  });

  test.describe("sans JavaScript", () => {
    test.use({ javaScriptEnabled: false });

    test("le sélecteur change de langue et le serveur pose le cookie", async ({ page, context }) => {
      await page.goto("/fr/a-propos");

      await page.getByRole("link", { name: "English" }).click();

      await expect(page).toHaveURL(/\/en\/about$/);
      expect((await localeCookie(context))?.value).toBe("en");
    });
  });
});
