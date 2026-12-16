import { expect, test } from "@playwright/test";

// La racine redirige selon la langue du navigateur : ce test en décrit un en français.
// Les autres langues sont couvertes par i18n.spec.ts.
test.use({ locale: "fr-FR" });

test("la page d'accueil répond avec le statut 200", async ({ page }) => {
  const response = await page.goto("/");

  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(/\/fr$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("la réponse n'expose pas l'en-tête X-Powered-By", async ({ request }) => {
  const response = await request.get("/fr");

  expect(response.status()).toBe(200);
  expect(response.headers()).not.toHaveProperty("x-powered-by");
});
