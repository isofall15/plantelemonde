import { expect, test } from "@playwright/test";

import { openHydrated } from "./helpers/i18n";
import { messages } from "./helpers/pages";

// Une page par gabarit : avec phrase secondaire (accueil), et sans (À propos).
for (const path of ["/fr", "/en/about"]) {
  test.describe(`habillage de ${path}`, () => {
    test.beforeEach(async ({ page }) => {
      // Sans l'animation d'entrée, les positions mesurées sont définitives.
      await page.emulateMedia({ reducedMotion: "reduce" });
    });

    test("l'emblème, le paysage et le feuillage s'affichent", async ({ page }) => {
      await page.goto(path);

      // L'emblème seul : l'accueil peut aussi montrer les photos des arbres et des planteurs.
      const emblem = page.locator('main img[src^="/logos/"]');
      await expect(emblem).toBeVisible();
      await expect.poll(() => emblem.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);

      const backgrounds = await page.evaluate(() => [
        getComputedStyle(document.querySelector(".scenery")!).backgroundImage,
        getComputedStyle(document.querySelector(".page-ambiance")!, "::before").backgroundImage,
        getComputedStyle(document.querySelector(".page-ambiance")!, "::after").backgroundImage,
      ]);
      const [scenery, ...leaves] = backgrounds.map((value) => /url\("(.+)"\)/.exec(value)?.[1] ?? "");
      expect(new URL(scenery!).pathname).toBe("/images/decor/paysage.svg");
      const response = await page.request.get(scenery!);
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toContain("image/svg+xml");

      // Le feuillage voyage avec la feuille de style : les deux côtés portent le même dessin, que le
      // navigateur sait lire.
      expect(leaves).toHaveLength(2);
      expect(new Set(leaves).size).toBe(1);
      expect(leaves[0]).toMatch(/^data:image\/svg\+xml,/);
      const width = await page.evaluate(async (source) => {
        const image = new Image();
        image.src = source.replaceAll('\\"', '"');
        await image.decode();
        return image.naturalWidth;
      }, leaves[0]!);
      expect(width).toBeGreaterThan(0);
    });

    // Les photos des personnes viennent d'un autre serveur, déjà réduites : elles ne sont pas l'habillage.
    test("les images de la page pèsent moins de 25 Ko en tout", async ({ page }) => {
      await page.goto(path, { waitUntil: "networkidle" });

      const images = await page.evaluate(() =>
        (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
          .filter((entry) => new URL(entry.name).origin === location.origin)
          .filter((entry) => /\.(?:avif|gif|jpe?g|png|svg|webp)$/.test(new URL(entry.name).pathname))
          .map((entry) => ({ name: new URL(entry.name).pathname, size: entry.encodedBodySize })),
      );

      // L'emblème de la page (une seule de ses deux tailles), celui de l'en-tête et le paysage : le
      // feuillage ne se télécharge plus à part.
      expect(images).toHaveLength(3);
      const total = images.reduce((sum, image) => sum + image.size, 0);
      expect(total).toBeGreaterThan(0);
      expect(total).toBeLessThan(25 * 1024);
    });

    for (const viewport of [
      { name: "à la taille du projet", size: null },
      { name: "sur un petit téléphone de 320 px", size: { width: 320, height: 568 } },
      { name: "sur un téléphone couché", size: { width: 740, height: 360 } },
    ]) {
      test(`${viewport.name}, rien ne déborde et aucun texte ne passe sur le paysage`, async ({ page }) => {
        if (viewport.size) await page.setViewportSize(viewport.size);
        await page.goto(path);
        await page.evaluate(async () => {
          await document.fonts.ready;
        });

        const { overflow, sceneryTop, lowestText } = await page.evaluate(() => {
          const texts = [...document.querySelectorAll("main h1, main p")];
          return {
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            sceneryTop: document.querySelector(".scenery")!.getBoundingClientRect().top,
            lowestText: Math.max(...texts.map((text) => text.getBoundingClientRect().bottom)),
          };
        });

        expect(overflow).toBeLessThanOrEqual(0);
        expect(lowestText).toBeLessThanOrEqual(sceneryTop);
      });
    }

    test("chaque langue du sélecteur offre une zone tactile de 48 px", async ({ page }) => {
      await openHydrated(page, path);

      // Le sélecteur affiché : dans l'en-tête sur grand écran, dans le pied de page sinon.
      const locale = path.startsWith("/en") ? "en" : "fr";
      const boxes = await page
        .getByRole("navigation", { name: messages[locale].a11y.languageSwitcher })
        .getByRole("link")
        .evaluateAll((links) => links.map((link) => link.getBoundingClientRect().toJSON() as DOMRect));

      expect(boxes).toHaveLength(2);
      for (const box of boxes) {
        expect(box.width).toBeGreaterThanOrEqual(48);
        expect(box.height).toBeGreaterThanOrEqual(48);
      }
    });
  });
}

test.describe("animation d'entrée", () => {
  for (const [preference, animation] of [
    ["no-preference", "rise"],
    ["reduce", "none"],
  ] as const) {
    test(`avec prefers-reduced-motion: ${preference}, l'animation est « ${animation} »`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: preference });
      await page.goto("/fr");

      await expect(page.locator("main")).toHaveCSS("animation-name", animation);
    });
  }
});
