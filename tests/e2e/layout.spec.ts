import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { SIGNED_IN_COOKIE } from "../../src/lib/auth/session-hint";

import { openHydrated } from "./helpers/i18n";
import { messages } from "./helpers/pages";
import { localSupabase, temporaryAccount } from "./helpers/session";

const { fr } = messages;

test.use({ locale: "fr-FR" });

test.describe("en-tête", () => {
  test("reste en haut de l'écran pendant le défilement", async ({ page }) => {
    await page.goto("/fr");
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    await expect.poll(() => page.locator("header").evaluate((header) => header.getBoundingClientRect().top)).toBe(0);
  });

  test("montre la navigation de bureau ou le menu hamburger, selon la place", async ({ page, viewport }) => {
    await page.goto("/fr");

    const header = page.locator("header");
    const nav = header.getByRole("navigation", { name: fr.a11y.mainNavigation });
    const menu = header.getByRole("button", { name: fr.a11y.openMenu });
    if (viewport!.width >= 1024) {
      await expect(nav.getByRole("link")).toHaveCount(8);
      await expect(menu).toBeHidden();
    } else {
      await expect(nav).toBeHidden();
      await expect(menu).toBeVisible();
    }
  });

  test("le bouton de don mène à la page de don", async ({ page }) => {
    await page.goto("/fr");

    await page.locator("header").getByRole("link", { name: fr.nav.donate }).click();

    await expect(page).toHaveURL(/\/fr\/sponsoring$/);
    // La page reprend le titre de l'ancien site, pas celui du bouton.
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.donate.title);
  });

  test("la Marketplace est proposée dans les menus", async ({ page }) => {
    await page.goto("/fr");

    await expect(page.locator('a[href="/fr/marketplace"]').first()).toBeAttached();
  });

  test("le sélecteur de langue est offert une fois, avec des zones tactiles de 48 px", async ({ page }) => {
    await openHydrated(page, "/fr");

    const switcher = page.getByRole("navigation", { name: fr.a11y.languageSwitcher });
    await expect(switcher).toHaveCount(1);

    const boxes = await switcher
      .getByRole("link")
      .evaluateAll((links) => links.map((link) => link.getBoundingClientRect().toJSON() as DOMRect));
    expect(boxes).toHaveLength(2);
    for (const box of boxes) {
      expect(box.width).toBeGreaterThanOrEqual(48);
      expect(box.height).toBeGreaterThanOrEqual(48);
    }
  });
});

// La cloche s'ajoute au bouton de don et au menu : à 320 px, l'en-tête n'avait plus la place.
test.describe("en-tête d'une personne connectée, à 320 px", () => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");
  // L'essai pose sa propre largeur : le faire avec le projet du téléphone suffit.
  test.beforeEach(({ viewport }) => {
    test.skip(viewport!.width >= 768, "Essai d'un petit téléphone.");
  });

  for (const locale of ["fr", "en"] as const) {
    test(`tient dans l'écran, cloche et bouton de don compris (${locale})`, async ({ context, page, baseURL }) => {
      const account = await temporaryAccount(baseURL!);
      try {
        await context.addCookies([...account.cookies, { name: SIGNED_IN_COOKIE, value: "1", url: baseURL! }]);
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto(`/${locale}`);

        const header = page.locator("header");
        const bell = header.locator("[data-bell]");
        const donate = header.getByRole("link", { name: messages[locale].nav.donate });
        const menu = header.getByRole("button", { name: messages[locale].a11y.openMenu });
        await expect(bell).toBeVisible();
        // Le pictogramme du bouton reste : il se lit sans savoir lire.
        await expect(donate.locator("svg")).toBeVisible();

        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
        for (const target of [header.getByRole("link").first(), bell, donate, menu]) {
          const box = (await target.boundingBox())!;
          expect(box.width).toBeGreaterThanOrEqual(48);
          expect(box.height).toBeGreaterThanOrEqual(48);
          expect(box.x + box.width).toBeLessThanOrEqual(320);
        }
      } finally {
        await account.remove();
      }
    });
  }
});

test.describe("lien d'évitement", () => {
  test("est le premier arrêt au clavier, apparaît, et conduit au contenu", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/fr/contact");
    // La page arrive sous sa forme d'attente (loading.tsx), son contenu caché à côté : il y a deux
    // `main#contenu` jusqu'à ce que React le montre, ce qui peut suivre la fin du chargement.
    await expect(page.locator("[data-page-skeleton]")).toHaveCount(0);

    const skip = page.getByRole("link", { name: fr.a11y.skipToContent });
    await expect(skip).not.toBeInViewport();

    await page.keyboard.press("Tab");
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport({ ratio: 1 });

    await page.keyboard.press("Enter");
    await expect(page.locator("main#contenu")).toBeFocused();
  });
});

test.describe("barre de navigation du téléphone", () => {
  test.beforeEach(({ viewport }) => {
    test.skip(viewport!.width >= 768, "La barre n'existe que sur téléphone.");
  });

  test("suit la page ouverte", async ({ page }) => {
    await openHydrated(page, "/fr/carte");
    const nav = page.getByRole("navigation", { name: fr.a11y.quickNavigation });
    await expect(nav.getByRole("link", { name: fr.nav.map })).toHaveAttribute("aria-current", "page");

    await nav.getByRole("link", { name: fr.nav.gallery }).click();

    await expect(page).toHaveURL(/\/fr\/galerie$/);
    await expect(nav.getByRole("link", { name: fr.nav.gallery })).toHaveAttribute("aria-current", "page");
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
  });

  test("offre cinq entrées d'au moins 48 px", async ({ page }) => {
    await page.goto("/fr");

    const boxes = await page
      .getByRole("navigation", { name: fr.a11y.quickNavigation })
      .getByRole("link")
      .evaluateAll((links) => links.map((link) => link.getBoundingClientRect().toJSON() as DOMRect));
    expect(boxes).toHaveLength(5);
    for (const box of boxes) {
      expect(box.width).toBeGreaterThanOrEqual(48);
      expect(box.height).toBeGreaterThanOrEqual(48);
    }
  });

  test("ne masque rien en bas de page, bouton central compris", async ({ page }) => {
    await openHydrated(page, "/fr");
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

    const { lowestContent, highestBar } = await page.evaluate(() => {
      const bottoms = [...document.querySelectorAll("footer a, footer p")].map(
        (element) => element.getBoundingClientRect().bottom,
      );
      const tops = [...document.querySelectorAll("nav[data-site-chrome] *")].map(
        (element) => element.getBoundingClientRect().top,
      );
      return { lowestContent: Math.max(...bottoms), highestBar: Math.min(...tops) };
    });
    expect(lowestContent).toBeLessThanOrEqual(highestBar);
  });
});

test.describe("zones sûres", () => {
  test("la page s'étend sous l'encoche, condition des marges env(safe-area-inset-*)", async ({ page }) => {
    await page.goto("/fr");

    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /viewport-fit=cover/);
  });
});

test.describe("page introuvable", () => {
  for (const [path, locale] of [
    ["/fr/nimporte-quoi", "fr"],
    ["/en/does/not/exist", "en"],
  ] as const) {
    test(`${path} répond 404, dans sa langue, avec un retour à l'accueil`, async ({ page }) => {
      const t = messages[locale].errors;

      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.notFoundTitle);

      await page.getByRole("link", { name: t.backHome }).click();
      await expect(page).toHaveURL(new RegExp(`/${locale}$`));
    });
  }

  test("ne présente aucune violation axe", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/fr/nimporte-quoi");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.errors.notFoundTitle);

    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();

    expect(violations.map(({ id, help }) => ({ id, help }))).toEqual([]);
  });
});

test.describe("accès refusé par défaut", () => {
  for (const [path, login] of [
    ["/fr/dashboard", "/fr/connexion"],
    ["/fr/admin", "/fr/connexion"],
    ["/en/dashboard", "/en/login"],
    ["/en/admin", "/en/login"],
  ] as const) {
    test(`${path} renvoie un visiteur vers ${login}`, async ({ request, baseURL }) => {
      const response = await request.get(path, { maxRedirects: 0 });

      expect(response.status()).toBe(307);
      const location = new URL(response.headers()["location"]!, baseURL);
      expect(location.pathname).toBe(login);
      expect(location.searchParams.get("next")).toBe(path);
    });
  }

  // Un produit ou une boutique qui n'existe pas, ou n'est plus visible du public.
  for (const path of ["/fr/marketplace/00000000-0000-4000-8000-000000000000", "/en/shop/00000000-0000-4000-8000-000000000000"]) {
    test(`${path} répond 404`, async ({ request }) => {
      const response = await request.get(path);

      expect(response.status()).toBe(404);
    });
  }
});

test.describe("titres des onglets", () => {
  for (const [path, title] of [
    ["/fr", `PlanteleMonde · ${fr.seo.homeTitle}`],
    ["/fr/contact", `${fr.pages.contact.title} · PlanteleMonde`],
    ["/en/about", `${messages.en.about.title} · PlanteleMonde`],
  ] as const) {
    test(`${path} s'intitule « ${title} »`, async ({ page }) => {
      await page.goto(path);

      await expect(page).toHaveTitle(title);
    });
  }
});

test.describe("page nue", () => {
  test("le styleguide n'a ni en-tête, ni pied de page, ni barre de navigation, ni lien d'évitement", async ({ page }) => {
    const response = await page.goto("/fr/styleguide");
    expect(response?.status()).toBe(200);

    await expect(page.locator("header[data-site-chrome]")).toBeHidden();
    await expect(page.locator("footer[data-site-chrome]")).toBeHidden();
    await expect(page.locator("nav[data-site-chrome]")).toBeHidden();
    await expect(page.locator("a[data-site-chrome]")).toBeHidden();
  });
});

test.describe("sans JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("toutes les entrées du site restent atteignables par le pied de page", async ({ page }) => {
    await page.goto("/fr");

    const nav = page.getByRole("navigation", { name: fr.a11y.footerNavigation });
    await nav.getByRole("link", { name: fr.nav.partners }).click();

    await expect(page).toHaveURL(/\/fr\/partenaires$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.pages.partners.title);
  });

  // Avec un loading.tsx, le contenu arrive dans un bloc caché qu'un script révèle.
  test("une page qui a un loading.tsx montre son contenu, à sa place, et pas son squelette", async ({ page }) => {
    await page.goto("/fr/a-propos");

    const title = page.getByRole("heading", { level: 1 });
    await expect(title).toHaveText(fr.about.title);
    await expect(page.locator("[aria-busy]")).toBeHidden();

    const [header, heading, footer] = await Promise.all([
      page.locator("header").boundingBox(),
      title.boundingBox(),
      page.locator("footer").boundingBox(),
    ]);
    expect(heading!.y).toBeGreaterThan(header!.y + header!.height);
    expect(heading!.y + heading!.height).toBeLessThan(footer!.y);
  });
});
