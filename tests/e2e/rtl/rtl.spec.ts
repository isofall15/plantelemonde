import { expect, test } from "@playwright/test";

import { openHydrated } from "../helpers/i18n";

import ar from "../../../src/i18n/messages/ar.json" with { type: "json" };
import en from "../../../src/i18n/messages/en.json" with { type: "json" };

test("/ar s'affiche en arabe, de droite à gauche", async ({ page }) => {
  const response = await page.goto("/ar");

  expect(response?.status()).toBe(200);
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("body")).toHaveCSS("direction", "rtl");
  await expect(page.getByText(ar.home.slogan)).toBeVisible();
  await expect(page.getByRole("navigation", { name: ar.a11y.languageSwitcher })).toBeVisible();
});

// Le repli sur le français d'une clé absente reste essayé par tests/unit/messages.test.ts : le
// brouillon arabe est désormais complet.
test("une page intérieure s'affiche en arabe", async ({ page }) => {
  await page.goto("/ar/a-propos");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ar.about.title);
});

for (const locale of ["es", "pt"] as const) {
  test(`le brouillon ${locale} est servi par le build d'essai, de gauche à droite`, async ({ page }) => {
    const response = await page.goto(`/${locale}`);

    expect(response?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("un navigateur en arabe est conduit vers /ar", async ({ request, baseURL }) => {
  const response = await request.get("/", { maxRedirects: 0, headers: { "accept-language": "ar" } });

  expect(response.status()).toBe(307);
  expect(new URL(response.headers().location ?? "", baseURL).pathname).toBe("/ar");
});

test("le sens change avec la langue, sans perdre la page ni ses paramètres", async ({ page }) => {
  await page.goto("/ar/a-propos?source=affiche");

  const english = page.getByRole("link", { name: "English" });
  await expect(english).toHaveAttribute("href", "/en/about?source=affiche");
  await english.click();
  await expect(page).toHaveURL(/\/en\/about\?source=affiche$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en.about.title);
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");

  await page.getByRole("link", { name: "العربية" }).click();
  await expect(page).toHaveURL(/\/ar\/a-propos\?source=affiche$/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});

test.describe("mise en page", () => {
  for (const path of ["/ar", "/ar/a-propos", "/ar/styleguide"]) {
    test(`${path} ne déborde pas horizontalement`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await page.evaluate(async () => {
        await document.fonts.ready;
      });

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test("les liens de langue se suivent de droite à gauche, entièrement dans l'écran", async ({ page }) => {
    await openHydrated(page, "/ar");
    const nav = page.getByRole("navigation", { name: ar.a11y.languageSwitcher });
    const boxes = await nav.getByRole("link").evaluateAll((links) =>
      links.map((link) => {
        const { left, right, top } = link.getBoundingClientRect();
        return { left, right, top: Math.round(top) };
      }),
    );

    // fr, en, es, pt et ar dans ce build d'essai.
    expect(boxes).toHaveLength(5);
    const width = page.viewportSize()?.width ?? 0;
    for (const [index, box] of boxes.entries()) {
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(width);

      const previous = boxes[index - 1];
      if (!previous) continue;
      // Sur la même ligne, le lien suivant est à gauche ; sinon, il est passé en dessous.
      if (box.top === previous.top) expect(box.right).toBeLessThanOrEqual(previous.left);
      else expect(box.top).toBeGreaterThan(previous.top);
    }
  });

  test("dans un bouton, l'icône est à droite du texte", async ({ page }) => {
    await openHydrated(page, "/ar");
    const current = page.getByRole("link", { name: "العربية" });

    const { icon, link } = await current.evaluate((element) => {
      const svg = element.querySelector("svg")!.getBoundingClientRect();
      const box = element.getBoundingClientRect();
      return { icon: svg.left + svg.width / 2, link: box.left + box.width / 2 };
    });
    expect(icon).toBeGreaterThan(link);
  });
});
