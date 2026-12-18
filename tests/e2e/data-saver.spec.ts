// Le mode économie de données sur le build de production : l'interrupteur du menu et du pied de
// page, sa mémoire, son déclenchement automatique et ses effets sur ce qui est téléchargé.
import { expect, test, type Page } from "@playwright/test";

import { openHydrated } from "./helpers/i18n";
import { messages } from "./helpers/pages";

const t = messages.fr.saver;
const flag = (page: Page) => page.locator("html[data-saver]");
const inFooter = (page: Page) => page.locator("footer").getByRole("switch", { name: t.label });
const decor = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.querySelector(".page-ambiance")!, "::before").backgroundImage);

test("le pied de page l'allume, et le choix reste à la visite suivante", async ({ page }) => {
  await openHydrated(page, "/fr/a-propos");
  await expect(flag(page)).toHaveCount(0);

  await inFooter(page).check();

  await expect(flag(page)).toHaveCount(1);
  await page.reload();
  await expect(flag(page)).toHaveCount(1);
  await expect(inFooter(page)).toBeChecked();
});

test("il s'allume tout seul quand le téléphone économise ses données, et retire les décors", async ({ page }) => {
  await openHydrated(page, "/fr/a-propos");
  expect(await decor(page)).not.toBe("none");
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true });
  });

  await page.reload();

  await expect(flag(page)).toHaveCount(1);
  expect(await decor(page)).toBe("none");
});

test("le menu le propose aussi", async ({ page, viewport }) => {
  test.skip(viewport!.width >= 1024, "Le menu hamburger n'existe que sous le palier de bureau.");
  await openHydrated(page, "/fr");

  await page.locator("header").getByRole("button", { name: messages.fr.a11y.openMenu }).click();

  await expect(page.getByRole("dialog").getByRole("switch", { name: t.label })).toBeVisible();
});
