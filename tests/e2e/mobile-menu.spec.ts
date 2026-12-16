import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { openHydrated } from "./helpers/i18n";
import { messages } from "./helpers/pages";

const { fr } = messages;

test.use({ locale: "fr-FR" });

test.beforeEach(({ viewport }) => {
  test.skip(viewport!.width >= 1024, "Le menu hamburger n'existe que sous le palier de bureau.");
});

const trigger = (page: Page) => page.locator("header").getByRole("button", { name: fr.a11y.openMenu });
const panel = (page: Page) => page.getByRole("dialog", { name: fr.a11y.menu });

async function openMenu(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Le bouton ne répond qu'une fois la page hydratée.
  await openHydrated(page, "/fr");
  await trigger(page).click();
  await expect(panel(page)).toBeVisible();
}

test("s'ouvre, et le bouton l'annonce", async ({ page }) => {
  await openHydrated(page, "/fr");
  await expect(panel(page)).toBeHidden();
  await expect(trigger(page)).toHaveAttribute("aria-expanded", "false");

  await trigger(page).click();

  await expect(panel(page)).toBeVisible();
  // Ouvert en modale, le menu rend le reste de la page inerte : le bouton se lit par le DOM.
  await expect(page.locator('header button[aria-haspopup="dialog"]')).toHaveAttribute("aria-expanded", "true");
});

test("propose les entrées secondaires, le compte et la langue", async ({ page }) => {
  await openMenu(page);

  for (const name of [fr.nav.statistics, fr.nav.about, fr.nav.partners, fr.nav.contact, fr.nav.login, fr.nav.signup]) {
    await expect(panel(page).getByRole("link", { name })).toBeVisible();
  }
  await expect(panel(page).getByRole("navigation", { name: fr.a11y.languageSwitcher })).toBeVisible();
  await expect(panel(page).getByRole("link", { name: fr.nav.donate })).toHaveCount(0);
});

test("ne répète les entrées de la barre du bas que là où elle n'existe pas", async ({ page, viewport }) => {
  await openMenu(page);

  const home = panel(page).getByRole("link", { name: fr.nav.home, exact: true });
  if (viewport!.width < 768) await expect(home).toBeHidden();
  else await expect(home).toBeVisible();
});

test("garde le focus dans le panneau, dans les deux sens", async ({ page }) => {
  await openMenu(page);

  for (const key of ["Tab", "Shift+Tab"]) {
    for (let press = 0; press < 16; press++) {
      await page.keyboard.press(key);
      expect(await page.evaluate(() => Boolean(document.activeElement?.closest("dialog[open]")))).toBe(true);
    }
  }
});

test("se ferme à la touche Échap et rend le focus au bouton", async ({ page }) => {
  await openMenu(page);

  await page.keyboard.press("Escape");

  await expect(panel(page)).toBeHidden();
  await expect(trigger(page)).toHaveAttribute("aria-expanded", "false");
  await expect(trigger(page)).toBeFocused();
});

test("se ferme avec son bouton", async ({ page }) => {
  await openMenu(page);

  await panel(page).getByRole("button", { name: fr.a11y.closeMenu }).click();

  await expect(panel(page)).toBeHidden();
});

test("se ferme au toucher du voile", async ({ page }) => {
  await openMenu(page);

  // Le panneau fait 320 px, collé au bord de fin : le bord de début est le voile.
  await page.mouse.click(10, 400);

  await expect(panel(page)).toBeHidden();
});

test("verrouille le défilement de la page tant qu'il est ouvert", async ({ page }) => {
  await openMenu(page);
  await expect(page.locator("html")).toHaveCSS("overflow", "hidden");

  await page.keyboard.press("Escape");

  await expect(page.locator("html")).not.toHaveCSS("overflow", "hidden");
});

test("se ferme quand on suit un lien", async ({ page }) => {
  await openMenu(page);

  await panel(page).getByRole("link", { name: fr.nav.contact }).click();

  await expect(page).toHaveURL(/\/fr\/contact$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.pages.contact.title);
  await expect(panel(page)).toBeHidden();
  await expect(page.locator("html")).not.toHaveCSS("overflow", "hidden");
});

test("permet de changer de langue", async ({ page }) => {
  await openMenu(page);

  await panel(page).getByRole("link", { name: "English" }).click();

  await expect(page).toHaveURL(/\/en\?source=test$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("ne présente aucune violation axe une fois ouvert", async ({ page }) => {
  await openMenu(page);

  const { violations } = await new AxeBuilder({ page })
    .include("dialog[open]")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();

  expect(violations.map(({ id, help }) => ({ id, help }))).toEqual([]);
});
