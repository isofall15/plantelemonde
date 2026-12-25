import { expect, test } from "@playwright/test";

import { writeDiannah } from "./helpers/captures";

// Une capture par projet Playwright, donc à 375, 768 et 1280 px. L'aperçu a des chiffres et des
// dates fixes : la capture ne change ni avec la base ni avec le jour.
// Le rendu des polices change d'un système à l'autre : les références ne valent que sous Linux.
test.skip(process.platform !== "linux", "Références produites et comparées sous Linux, dans la CI.");

test("les statistiques correspondent à leur référence visuelle", { tag: "@visual" }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/fr/styleguide/statistiques", { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);

  // La barre du bas est fixe : avec une fenêtre aussi haute que la page, elle ne masque rien.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: page.viewportSize()!.width, height });

  await writeDiannah(page);
  await expect(page).toHaveScreenshot("statistiques.png", { fullPage: true, animations: "disabled" });
});
