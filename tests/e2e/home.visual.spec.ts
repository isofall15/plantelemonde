import { expect, test } from "@playwright/test";

import { writeDiannah } from "./helpers/captures";
import { stubMap } from "./helpers/map";

// Une capture par projet Playwright, donc à 375, 768 et 1280 px.
// Le rendu des polices change d'un système à l'autre : les références ne valent que sous Linux.
test.skip(process.platform !== "linux", "Références produites et comparées sous Linux, dans la CI.");
test.use({ bypassCSP: true });

// La page est montrée avec ses données fixes (/styleguide/accueil) : ni base ni jour n'y changent rien.
test("la page d'accueil correspond à sa référence visuelle", { tag: "@visual" }, async ({ page, viewport }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  // L'aperçu de la carte est servi par le test : ni réseau ni base dans la capture.
  await stubMap(page);
  await page.goto("/fr/styleguide/accueil", { waitUntil: "networkidle" });
  // Il ne se charge qu'une fois vu.
  await page.locator("[data-map-preview]").scrollIntoViewIfNeeded();
  await expect(page.locator("[data-map-preview] [data-map-marker]")).toHaveCount(2);
  await expect(page.locator(".leaflet-tile:not(.leaflet-tile-loaded)")).toHaveCount(0);
  await page.evaluate(async () => {
    window.scrollTo(0, 0);
    // Une image différée que l'écran n'a jamais approchée n'est pas demandée, et `decode` l'attendrait
    // sans fin : sur un téléphone, la page est assez longue pour en avoir.
    for (const image of document.images) image.loading = "eager";
    await document.fonts.ready;
    await Promise.all([...document.images].filter((image) => image.checkVisibility()).map((image) => image.decode()));
  });

  // La barre du bas est fixe : avec une fenêtre aussi haute que la page, elle ne masque rien.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: viewport!.width, height });

  await writeDiannah(page);
  await expect(page).toHaveScreenshot("accueil.png", { fullPage: true, animations: "disabled" });
});
