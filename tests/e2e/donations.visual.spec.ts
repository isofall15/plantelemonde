import { expect, test } from "@playwright/test";

import { writeDiannah } from "./helpers/captures";

// Une capture par projet, donc à 375, 768 et 1280 px. Références sous Linux seulement.
test.skip(process.platform !== "linux", "Références produites et comparées sous Linux, dans la CI.");
test.use({ bypassCSP: true });

test("la page de don correspond à sa référence visuelle", { tag: "@visual" }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  // La vérification anti-robot vient de Cloudflare : hors de la capture, et sans réseau.
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    route.fulfill({ contentType: "application/javascript", body: "window.turnstile = { render: () => 'w', remove() {} };" }),
  );
  await page.goto("/fr/sponsoring", { waitUntil: "networkidle" });
  // La barre du bas est fixe : avec une fenêtre aussi haute que la page, elle ne masque rien.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: page.viewportSize()!.width, height });
  await page.evaluate(() => document.fonts.ready.then(() => null));

  await writeDiannah(page);
  await expect(page).toHaveScreenshot("don.png", { fullPage: true, animations: "disabled" });
});
