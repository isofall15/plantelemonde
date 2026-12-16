import { expect, type Page } from "@playwright/test";

/**
 * Ouvre une page qui porte le sélecteur de langue et attend son hydratation.
 * Les paramètres de recherche ne sont ajoutés aux liens qu'à ce moment-là : ils servent de signal.
 */
export async function openHydrated(page: Page, path: string) {
  await page.goto(`${path}?source=test`);
  await expect(page.getByRole("link", { name: "English" })).toHaveAttribute("href", /\?source=test$/);
}
