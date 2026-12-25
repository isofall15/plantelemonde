import { expect, test } from "@playwright/test";

import { writeDiannah } from "./helpers/captures";
import { openMap, stubMap } from "./helpers/map";

// Une capture par projet Playwright, donc à 375, 768 et 1280 px. Fond de carte, arbres et listes sont
// fixes : la capture ne change ni avec le réseau, ni avec la base, ni avec le jour.
// Le rendu des polices change d'un système à l'autre : les références ne valent que sous Linux.
test.skip(process.platform !== "linux", "Références produites et comparées sous Linux, dans la CI.");
test.use({ bypassCSP: true });

test("la carte mondiale correspond à sa référence visuelle", { tag: "@visual" }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  // La hauteur de la carte suit celle de la fenêtre : figée, elle ne grandit pas avec la capture.
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = "[data-map] > div:first-child { height: 28rem !important; min-height: 0 !important; }";
      document.head.append(style);
    });
  });
  await stubMap(page);
  await openMap(page);
  await expect(page.locator('[data-map-marker="group"]')).toHaveCount(2);
  await expect(page.locator(".leaflet-tile:not(.leaflet-tile-loaded)")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);

  // La barre du bas est fixe : avec une fenêtre aussi haute que la page, elle ne masque rien.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: page.viewportSize()!.width, height });

  await writeDiannah(page);
  await expect(page).toHaveScreenshot("carte.png", { fullPage: true, animations: "disabled" });
});
