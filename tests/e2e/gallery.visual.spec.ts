import { expect, test, type Page } from "@playwright/test";

import { writeDiannah } from "./helpers/captures";

// Une capture par projet Playwright, donc à 375, 768 et 1280 px. Les aperçus ont des arbres, des
// textes et des dates fixes, et des images du dépôt : la capture ne change ni avec la base ni avec le
// jour. Le rendu des polices change d'un système à l'autre : les références ne valent que sous Linux.
test.skip(process.platform !== "linux", "Références produites et comparées sous Linux, dans la CI.");

async function settle(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);

  // La barre du bas est fixe : avec une fenêtre aussi haute que la page, elle ne masque rien. Toutes
  // les photos entrent alors dans l'écran, donc toutes sont chargées malgré le chargement différé.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: page.viewportSize()!.width, height });
  await page.waitForFunction(() => [...document.images].every((image) => image.complete));
}

test("la galerie correspond à sa référence visuelle", { tag: "@visual" }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/fr/styleguide/galerie", { waitUntil: "networkidle" });
  await settle(page);

  await writeDiannah(page);
  await expect(page).toHaveScreenshot("galerie.png", { fullPage: true, animations: "disabled" });
});

test("un profil public correspond à sa référence visuelle", { tag: "@visual" }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/fr/styleguide/profil", { waitUntil: "networkidle" });
  await settle(page);

  await writeDiannah(page);
  await expect(page).toHaveScreenshot("profil-public.png", { fullPage: true, animations: "disabled" });
});
