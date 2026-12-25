import { expect, test, type Page } from "@playwright/test";

import { writeDiannah } from "./helpers/captures";

// Une capture par projet Playwright, donc à 375, 768 et 1280 px. La page Partenaires est montrée
// avec ses partenaires fixes ; les autres ne dépendent pas de la base (celle de la CI n'a aucun
// partenaire). Le rendu des polices change d'un système à l'autre : références sous Linux seulement.
test.skip(process.platform !== "linux", "Références produites et comparées sous Linux, dans la CI.");
test.use({ bypassCSP: true });

async function open(page: Page, path: string) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  // La vérification anti-robot vient de Cloudflare : hors de la capture, et sans réseau.
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    route.fulfill({ contentType: "application/javascript", body: "window.turnstile = { render: () => 'w', remove() {} };" }),
  );
  await page.goto(path, { waitUntil: "networkidle" });
  // La barre du bas est fixe : avec une fenêtre aussi haute que la page, elle ne masque rien.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: page.viewportSize()!.width, height });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.waitForFunction(() => [...document.images].every((image) => image.complete));
}

const options = { fullPage: true, animations: "disabled" } as const;

test("la page À propos correspond à sa référence visuelle", { tag: "@visual" }, async ({ page }) => {
  await open(page, "/fr/a-propos");
  await writeDiannah(page);
  await expect(page).toHaveScreenshot("a-propos.png", options);
});

test("la page Partenaires correspond à sa référence visuelle", { tag: "@visual" }, async ({ page }) => {
  await open(page, "/fr/styleguide/partenaires");
  await writeDiannah(page);
  await expect(page).toHaveScreenshot("partenaires.png", options);
});

test("la page Contact correspond à sa référence visuelle", { tag: "@visual" }, async ({ page }) => {
  await open(page, "/fr/contact");
  await writeDiannah(page);
  await expect(page).toHaveScreenshot("contact.png", options);
});

test("les mentions légales correspondent à leur référence visuelle", { tag: "@visual" }, async ({ page }) => {
  await open(page, "/fr/mentions-legales");
  await writeDiannah(page);
  await expect(page).toHaveScreenshot("mentions-legales.png", options);
});
