import { expect, test } from "@playwright/test";

import { stubMap } from "./helpers/map";

// Une capture par projet Playwright, donc à 375, 768 et 1280 px.
// Le rendu des polices change d'un système à l'autre : les références ne valent que sous Linux.
test.skip(process.platform !== "linux", "Références produites et comparées sous Linux, dans la CI.");
test.use({ bypassCSP: true });

test("la page d'accueil provisoire correspond à sa référence visuelle", { tag: "@visual" }, async ({ page, viewport }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Le premier écran de l'accueil a la hauteur de la fenêtre : figé, il ne grandit pas avec la capture.
  await page.addInitScript((height) => {
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = `main > .min-h-svh { min-height: ${height}px !important; }`;
      document.head.append(style);
    });
  }, viewport!.height);
  // L'aperçu de la carte est servi par le test : ni réseau ni base dans la capture.
  await stubMap(page);
  await page.goto("/fr", { waitUntil: "networkidle" });
  // Il ne se charge qu'une fois vu.
  await page.locator("[data-map-preview]").scrollIntoViewIfNeeded();
  await expect(page.locator("[data-map-preview] [data-map-marker]")).toHaveCount(2);
  await expect(page.locator(".leaflet-tile:not(.leaflet-tile-loaded)")).toHaveCount(0);
  await page.evaluate(async () => {
    window.scrollTo(0, 0);
    await document.fonts.ready;
    await Promise.all([...document.images].filter((image) => image.checkVisibility()).map((image) => image.decode()));
  });

  // La barre du bas est fixe : avec une fenêtre aussi haute que la page, elle ne masque rien.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: viewport!.width, height });

  await expect(page).toHaveScreenshot("accueil.png", { fullPage: true, animations: "disabled" });
});
