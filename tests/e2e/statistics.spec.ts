// Les statistiques publiques, sur le build de production. La page réelle dépend du contenu de la
// base : ce qui demande des chiffres précis se vérifie sur l'aperçu, rempli de valeurs fixes.
import { expect, test, type Page } from "@playwright/test";

import { messages } from "./helpers/pages";
import { expectSoundScreen } from "./helpers/screens";
import { localSupabase } from "./helpers/session";

const preview = "/fr/styleguide/statistiques";
const { stats } = messages.fr;
const total = /^12\s480$/;

const counter = (page: Page) => page.locator("[data-world-counter] [data-counter]");
const panel = (page: Page, period: string) => page.locator(`[data-period="${period}"]`);

/** Note chaque valeur que le compteur affiche, image par image, depuis le chargement. */
async function recordCounter(page: Page) {
  await page.addInitScript(() => {
    const seen: number[] = [];
    Object.assign(window, { seen });
    const watch = () => {
      const text = document.querySelector("[data-world-counter] [data-counter]")?.textContent;
      if (text) seen.push(Number(text.replace(/\D/g, "")));
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
}

const seenValues = (page: Page) => page.evaluate(() => (window as unknown as { seen: number[] }).seen);

test.describe("la page publique", () => {
  for (const [locale, path] of [
    ["fr", "/fr/statistiques"],
    ["en", "/en/statistics"],
  ] as const) {
    test(`s'ouvre sans compte, en ${locale}`, async ({ page }) => {
      const response = await page.goto(path);

      expect(response?.status()).toBe(200);
      expect(new URL(page.url()).pathname).toBe(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(messages[locale].pages.statistics.title);
      await expect(page.getByText(messages[locale].stats.approvedOnly)).toBeVisible();
    });
  }

  test("le navigateur n'interroge ni Supabase ni la table des plantations", async ({ page }) => {
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));

    await page.goto("/fr/statistiques", { waitUntil: "networkidle" });
    await page.goto(preview, { waitUntil: "networkidle" });

    expect(requests.length).toBeGreaterThan(0);
    // Seules les photos de profil publiques viennent du stockage : le podium les montre.
    const data = requests.filter((url) => !url.includes("/storage/v1/object/public/avatars/"));
    expect(data.filter((url) => /\/rest\/v1|supabase|:57321|plantations/i.test(url))).toEqual([]);
  });

  for (const path of ["/fr/statistiques", "/en/statistics", "/fr/statistiques/pays/1", "/en/statistics/countries/1"]) {
    test(`${path} est gardée une minute par le cache`, async ({ request }) => {
      const response = await request.get(path);

      expect(response.status()).toBe(200);
      expect(response.headers()["cache-control"]).toContain("s-maxage=60");
      expect(response.headers()["cache-control"]).toContain("stale-while-revalidate");
    });
  }
});

test.describe("les chiffres clés", () => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");

  test("sont servis sans compte, en quelques octets, et gardés par le CDN", async ({ request }) => {
    const response = await request.get("/api/statistics/summary");

    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toBe("public, max-age=0, s-maxage=60, stale-while-revalidate=300");
    const { data } = (await response.json()) as { data: Record<string, unknown> };
    expect(Object.keys(data).sort()).toEqual(["countries", "planters", "trees", "week"]);
    for (const value of Object.values(data)) expect(value).toEqual(expect.any(Number));
    expect((await response.body()).byteLength).toBeLessThan(256);
  });

  test("ne s'écrivent pas par cette adresse", async ({ request }) => {
    const response = await request.post("/api/statistics/summary", { data: { trees: 1_000_000 } });

    expect(response.status()).toBe(405);
  });
});

test.describe("le podium des planteurs", () => {
  test("met le premier au milieu, sur la marche la plus haute, sans défaut d'accessibilité", async ({ page }) => {
    await page.goto(preview);
    const podium = page.getByRole("list", { name: stats.podium.title });
    const places = podium.getByRole("listitem");
    await expect(places).toHaveCount(3);
    await expect(places.first()).toContainText("Aminata Diallo");
    await podium.scrollIntoViewIfNeeded();

    const [first, second, third] = await Promise.all(
      [0, 1, 2].map(async (index) => (await places.nth(index).locator(".podium-block").boundingBox())!),
    );
    expect(second!.x).toBeLessThan(first!.x);
    expect(first!.x).toBeLessThan(third!.x);
    expect(first!.height).toBeGreaterThan(second!.height);
    expect(second!.height).toBeGreaterThan(third!.height);
    await expectSoundScreen(page);
  });

  test("est servi sans compte, gardé par le CDN, avec les seules données publiques", async ({ request }) => {
    test.skip(!localSupabase(), "Supabase local requis : npm run db:start");

    const response = await request.get("/api/statistics/podium");

    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toBe("public, max-age=0, s-maxage=60, stale-while-revalidate=300");
    const { data } = (await response.json()) as { data: Record<string, unknown>[] };
    expect(data.length).toBeLessThanOrEqual(3);
    for (const planter of data) expect(Object.keys(planter).sort()).toEqual(["avatar", "id", "name", "trees"]);
  });
});

test.describe("le classement des pays", () => {
  for (const [locale, path] of [
    ["fr", "/fr/statistiques/pays/1"],
    ["en", "/en/statistics/countries/1"],
  ] as const) {
    test(`s'ouvre sans compte, en ${locale}`, async ({ page }) => {
      const response = await page.goto(path);

      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(messages[locale].stats.ranking.title);
    });
  }

  // De 2 à 13 : toutes les pages que les 249 pays du monde peuvent remplir.
  for (const page of [2, 13]) {
    test(`sa page ${page} existe déjà, avant d'avoir de quoi la remplir`, async ({ request }) => {
      expect((await request.get(`/fr/statistiques/pays/${page}`)).status()).toBe(200);
    });
  }

  for (const value of ["14", "0", "abc"]) {
    test(`« ${value} » n'est pas une page`, async ({ request }) => {
      expect((await request.get(`/fr/statistiques/pays/${value}`)).status()).toBe(404);
    });
  }
});

test.describe("la page remplie", () => {
  test("montre le total, les chiffres clés et les répartitions", async ({ page }) => {
    await page.goto(preview);

    await expect(counter(page)).toHaveText(total);
    await expect(page.locator("dl dd")).toHaveText([/1\s936/, "214", "17"]);
    await expect(page.getByRole("list", { name: stats.byCountry.title }).getByRole("listitem")).toHaveCount(10);
    await expect(page.getByRole("list", { name: stats.continents.title }).getByRole("listitem")).toHaveCount(5);
    await expect(page.getByRole("list", { name: stats.species.title }).getByRole("listitem")).toHaveCount(9);
  });

  test("on change de période d'un geste, sans recharger la page", async ({ page }) => {
    await page.goto(preview);
    await expect(panel(page, "day")).toBeVisible();
    await expect(panel(page, "month")).toBeHidden();
    await page.evaluate(() => Object.assign(window, { untouched: true }));

    await page.getByText(stats.evolution.periods.month, { exact: true }).click();

    await expect(panel(page, "month")).toBeVisible();
    await expect(panel(page, "day")).toBeHidden();
    await expect(panel(page, "week")).toBeHidden();
    await expect(page.getByRole("img", { name: stats.evolution.charts.month })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { untouched?: boolean }).untouched)).toBe(true);
  });

  test("on en change aussi au clavier", async ({ page }) => {
    await page.goto(preview);

    await page.getByRole("radio", { name: stats.evolution.periods.day }).focus();
    await page.keyboard.press("ArrowRight");

    await expect(page.getByRole("radio", { name: stats.evolution.periods.week })).toBeChecked();
    await expect(panel(page, "week")).toBeVisible();
  });

  test("le compteur monte jusqu'au vrai chiffre, sans jamais passer par zéro", async ({ page }) => {
    await recordCounter(page);
    await page.goto(preview);

    await expect.poll(async () => (await seenValues(page)).some((value) => value < 12_480)).toBe(true);
    await expect(counter(page)).toHaveText(total);

    const values = await seenValues(page);
    expect(Math.min(...values)).toBeGreaterThan(11_000);
    expect(Math.max(...values)).toBe(12_480);
  });

  test("avec « réduire les animations », il ne bouge pas", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await recordCounter(page);
    await page.goto(preview, { waitUntil: "networkidle" });
    await page.waitForTimeout(800);

    expect(new Set(await seenValues(page))).toEqual(new Set([12_480]));
  });

  test("tient à l'écran, sans rien qu'axe refuse", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(preview);

    await expectSoundScreen(page);
  });
});

test.describe("sans JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("les chiffres sont déjà là, et la période change quand même", async ({ page }) => {
    await page.goto(preview);

    await expect(counter(page)).toHaveText(total);
    await page.getByText(stats.evolution.periods.week, { exact: true }).click();
    await expect(panel(page, "week")).toBeVisible();
    await expect(panel(page, "day")).toBeHidden();
  });
});
