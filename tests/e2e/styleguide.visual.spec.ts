import { expect, test } from "@playwright/test";

import { writeDiannah } from "./helpers/captures";
import { openStyleguide } from "./helpers/styleguide";

// Une capture par projet Playwright, donc à 375, 768 et 1280 px.
// Le rendu des polices change d'un système à l'autre : les références ne valent que sous Linux.
test.skip(process.platform !== "linux", "Références produites et comparées sous Linux, dans la CI.");

test("le styleguide correspond à sa référence visuelle", { tag: "@visual" }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openStyleguide(page);

  // Une capture de page entière doit inclure les images chargées en différé.
  await page.evaluate(async () => {
    const images = [...document.images];
    for (const image of images) image.loading = "eager";
    await Promise.all(images.map((image) => image.decode()));
  });

  await writeDiannah(page);
  await expect(page).toHaveScreenshot("styleguide.png", { fullPage: true, animations: "disabled" });
});
