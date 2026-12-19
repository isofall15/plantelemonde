/**
 * En lecture seule : rien n'est créé ni modifié. Cette partie peut viser la production.
 */
import { publicPages } from "../e2e/helpers/pages";

import { expect, isProduction, test, turnstileResponse } from "./site";

test("chaque page publique répond, avec un titre et sans blocage de sa politique de contenu", async ({ page }) => {
  const blocked: string[] = [];
  page.on("console", (message) => {
    if (/content security policy/i.test(message.text())) blocked.push(message.text());
  });

  for (const { path } of publicPages) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(page, path).toHaveTitle(/PlanteleMonde/);
    await expect(page.getByRole("heading", { level: 1 }), path).toBeVisible();
  }
  expect(blocked).toEqual([]);
});

test("le compteur répond", async ({ request }) => {
  const response = await request.get("/api/statistics/summary");
  expect(response.status()).toBe(200);
  const { data } = (await response.json()) as { data: { trees: number; planters: number } };
  expect(data.trees).toBeGreaterThanOrEqual(0);
  expect(data.planters).toBeGreaterThanOrEqual(0);
});

test("les en-têtes de sécurité sont posés", async ({ request, baseURL }) => {
  const headers = (await request.get("/fr")).headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).toContain("script-src-attr 'none'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  if (baseURL?.startsWith("https:")) expect(headers["strict-transport-security"]).toContain("max-age=");
});

test("le plan du site et robots.txt parlent de la même adresse que les pages", async ({ page, request }) => {
  await page.goto("/fr");
  const origin = new URL((await page.locator('link[rel="canonical"]').getAttribute("href")) ?? "").origin;
  if (isProduction(origin)) expect(origin).toBe("https://www.plantelemonde.com");

  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toContain(`Sitemap: ${origin}/sitemap.xml`);

  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  expect(await sitemap.text()).toContain(`<loc>${origin}/fr</loc>`);
});

test("les zones privées restent fermées à un visiteur", async ({ page, request }) => {
  for (const path of ["/fr/dashboard", "/fr/admin", "/fr/planter"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/fr\/connexion\?next=/);
  }
  expect((await request.get("/api/plantations")).status()).toBe(401);
});

test("l'anti-robot du formulaire d'inscription se charge", async ({ page }) => {
  await page.goto("/fr/inscription");
  // Le champ que Cloudflare pose quand son widget s'affiche. En production, il ne se remplit pas
  // forcément pour un navigateur automatisé : on ne regarde que sa présence.
  await expect(turnstileResponse(page)).toBeAttached({ timeout: 30_000 });
});

test("l'application installable est servie", async ({ request }) => {
  expect((await request.get("/manifest.json")).status()).toBe(200);
  expect((await request.get("/sw.js")).status()).toBe(200);
});

test("le domaine nu et HTTP mènent à l'adresse officielle", async ({ request, baseURL }) => {
  test.skip(new URL(baseURL!).hostname !== "www.plantelemonde.com", "production seulement");

  for (const address of ["https://plantelemonde.com/fr", "http://plantelemonde.com/fr", "http://www.plantelemonde.com/fr"]) {
    const response = await request.get(address);
    expect(response.url(), address).toBe("https://www.plantelemonde.com/fr");
  }
});
