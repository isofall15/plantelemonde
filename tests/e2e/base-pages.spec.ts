import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { messages, privatePages, publicPages } from "./helpers/pages";
import { expectSoundScreen } from "./helpers/screens";
import { useSession } from "./helpers/session";

// Ces tests tournent dans les trois projets : 375, 768 et 1280 px. Les pages privées passent
// les mêmes, avec la session d'un compte autorisé à les ouvrir.
for (const { locale, path, account } of [...publicPages, ...privatePages]) {
  test.describe(path, () => {
    useSession(account);

    test("tient dans l'écran, avec le bouton de don visible et la bonne navigation", async ({ page, viewport }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await page.evaluate(async () => {
        await document.fonts.ready;
      });

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);

      const donate = page.locator("header").getByRole("link", { name: messages[locale].nav.donate });
      await expect(donate).toBeVisible();
      await expect(donate).toBeInViewport({ ratio: 1 });

      const bottomNav = page.getByRole("navigation", { name: messages[locale].a11y.quickNavigation });
      if (viewport!.width < 768) await expect(bottomNav).toBeVisible();
      else await expect(bottomNav).toBeHidden();
    });

    test("a ses repères, un seul titre de premier niveau et ses métadonnées", async ({ page }) => {
      await page.goto(path);

      await expect(page.locator("header")).toHaveCount(1);
      await expect(page.locator("main")).toHaveCount(1);
      await expect(page.locator("footer")).toHaveCount(1);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("h1")).not.toBeEmpty();
      await expect(page).toHaveTitle(/PlanteleMonde/);
      await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /.+/);
    });

    test("ne présente aucune violation axe", async ({ page }) => {
      // Sans l'animation d'entrée : axe mesurerait les contrastes sur des textes à demi transparents.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(path);
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();

      expect(violations.map(({ id, help, nodes }) => ({ id, help, targets: nodes.map(({ target }) => target) }))).toEqual(
        [],
      );
    });
  });
}

// La page 404 n'est pas une adresse du site : elle est vérifiée à part, aux trois tailles.
for (const path of ["/fr/cette-page-n-existe-pas", "/en/this-page-does-not-exist"]) {
  test(`la page introuvable ${path} tient dans l'écran et ne présente aucune violation axe`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path);
    await expectSoundScreen(page);
  });
}
