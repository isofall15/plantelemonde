// La carte mondiale, sur le build de production. Les réponses sont fixes (helpers/map.ts), sauf dans
// le dernier groupe, qui fait le trajet entier avec la base locale.
import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { groups, openMap, points, stubMap, tree } from "./helpers/map";
import { messages } from "./helpers/pages";
import { expectSoundScreen } from "./helpers/screens";
import { localSupabase, temporaryAccount } from "./helpers/session";
import { discard, plantFor } from "./helpers/trees";

const { map, home } = messages.fr;
const zoomIn = (page: Page) => page.getByRole("button", { name: map.zoomIn, exact: true });
const zoomOut = (page: Page) => page.getByRole("button", { name: map.zoomOut, exact: true });
const latest = (page: Page) => page.locator("[data-map-latest]").getByRole("button");
const saver = (page: Page) => page.getByRole("switch", { name: map.saver.label });

// Plus long que le délai de 300 ms avant une requête : au-delà, une requête de trop serait partie.
const SETTLE_MS = 1_200;

test.beforeEach(async ({ page }) => {
  // Sans animation, la carte change de zoom d'un coup.
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test.describe("la page", () => {
  for (const [locale, path] of [
    ["fr", "/fr/carte"],
    ["en", "/en/map"],
  ] as const) {
    test(`s'ouvre sans compte et dit que les positions sont approximatives, en ${locale}`, async ({ page }) => {
      await stubMap(page);

      await openMap(page, path);

      await expect(page.getByRole("heading", { level: 1 })).toHaveText(messages[locale].map.heading);
      await expect(page.getByText(messages[locale].map.approximate)).toBeVisible();
    });
  }

  test("montre les groupes d'arbres avec leur nombre, sur un fond de carte crédité", async ({ page }) => {
    const asked = await stubMap(page);

    await openMap(page);

    await expect(page.locator('[data-map-marker="group"]')).toHaveText(["82", "12"]);
    await expect(page.locator("[data-map-count]")).toBeVisible();
    await expect(page.locator(".leaflet-control-attribution")).toContainText("OpenStreetMap");
    expect(asked.tiles.length).toBeGreaterThan(0);
  });

  test("ne demande qu'une zone bornée, au zoom affiché, sans passer par Supabase", async ({ page }) => {
    const direct: string[] = [];
    page.on("request", (request) => {
      if (/\/rest\/v1|:57321/.test(request.url())) direct.push(request.url());
    });
    const asked = await stubMap(page);

    await openMap(page);

    expect(asked.views).toHaveLength(1);
    expect(asked.views[0]!.get("zoom")).toBe("3");
    expect(asked.views[0]!.get("bbox")!.split(",")).toHaveLength(4);
    expect(direct).toEqual([]);
  });

  test("un échec laisse un message et un bouton pour réessayer", async ({ page }) => {
    await stubMap(page);
    let failing = true;
    await page.route(/\/api\/map\/plantations\?/, (route) =>
      failing ? route.fulfill({ status: 500, json: { error: { code: "INTERNAL" } } }) : route.fallback(),
    );

    await page.goto("/fr/carte");
    await expect(page.getByText(map.error.title)).toBeVisible();
    failing = false;
    await page.getByRole("button", { name: map.error.retry }).click();

    await expect(page.locator('[data-map-marker="group"]')).toHaveCount(2);
    await expect(page.getByText(map.error.title)).toBeHidden();
  });
});

test.describe("déplacements", () => {
  test("une suite de mouvements ne fait qu'une requête, une fois la carte arrêtée", async ({ page }) => {
    const asked = await stubMap(page);
    await openMap(page);
    const before = asked.views.length;

    // Trois zooms à 80 ms d'intervalle, rythmés dans la page pour ne pas dépendre de la machine.
    await zoomIn(page).evaluate(async (button: HTMLElement) => {
      for (let step = 0; step < 3; step++) {
        button.click();
        await new Promise((done) => setTimeout(done, 80));
      }
    });
    await page.waitForTimeout(SETTLE_MS);

    expect(asked.views.slice(before).map((query) => query.get("zoom"))).toEqual(["6"]);
  });

  test("revenir sur une zone déjà vue ne redemande rien", async ({ page }) => {
    const asked = await stubMap(page);
    await openMap(page);

    await zoomIn(page).click();
    await expect.poll(() => asked.views.map((query) => query.get("zoom"))).toEqual(["3", "4"]);
    await zoomOut(page).click();
    await page.waitForTimeout(SETTLE_MS);

    expect(asked.views.map((query) => query.get("zoom"))).toEqual(["3", "4"]);
  });

  test("un appui sur un groupe rapproche la carte de lui", async ({ page }) => {
    const asked = await stubMap(page);
    await openMap(page);

    await page.getByTitle("82 arbres ici. Zoomer").click();

    await expect.poll(() => asked.views.at(-1)!.get("zoom")).toBe("5");
  });

  test("le zoom se commande au clavier", async ({ page }) => {
    const asked = await stubMap(page);
    await openMap(page);

    await zoomIn(page).focus();
    await page.keyboard.press("Enter");

    await expect.poll(() => asked.views.at(-1)!.get("zoom")).toBe("4");
  });
});

test.describe("la fiche d'un arbre", () => {
  test("s'ouvre d'un clic sur l'arbre, avec sa photo, son planteur et son message", async ({ page }) => {
    const asked = await stubMap(page, { view: points });
    await openMap(page);

    await page.getByTitle(map.marker.tree).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Manguier" })).toBeVisible();
    await expect(dialog).toContainText("Awa Diatta");
    await expect(dialog).toContainText("Kafountine, Sénégal");
    await expect(dialog).toContainText("10 décembre 2026");
    await expect(dialog).toContainText("Pour ma fille");
    await expect.poll(() => asked.photos).toBe(1);
  });

  test("s'ouvre d'un appui du doigt", async ({ page, hasTouch }) => {
    test.skip(!hasTouch, "Écran sans toucher.");
    await stubMap(page, { view: points });
    await openMap(page);

    await page.getByTitle(map.marker.tree).tap();

    await expect(page.getByRole("dialog")).toContainText("Awa Diatta");
  });

  test("s'ouvre au clavier depuis la liste, et Échap y ramène", async ({ page }) => {
    await stubMap(page);
    await openMap(page);
    const entry = latest(page);

    await entry.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeFocused();
    await page.keyboard.press("Escape");

    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(entry).toBeFocused();
  });

  test("affiche le message d'un planteur comme du texte", async ({ page }) => {
    const message = '<img src="x" onerror="window.__injecte = true">';
    await stubMap(page, { tree: { ...tree, message, photo: null } });
    await openMap(page);

    await latest(page).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(message);
    await expect(dialog.locator("img")).toHaveCount(0);
    expect(await page.evaluate(() => "__injecte" in window)).toBe(false);
  });
});

test.describe("filtres", () => {
  test("s'inscrivent dans l'adresse, partent avec la requête et survivent à un rechargement", async ({ page }) => {
    const asked = await stubMap(page);
    await openMap(page);

    await page.locator("[data-map-filters] summary").click();
    await page.getByLabel(map.filters.country, { exact: true }).selectOption("SN");
    await page.getByLabel(map.filters.recent).check();

    await expect(page).toHaveURL(/\/fr\/carte\?country=SN&recent=1$/);
    await expect.poll(() => [asked.views.at(-1)!.get("country"), asked.views.at(-1)!.get("recent")]).toEqual(["SN", "1"]);

    await page.reload();
    await page.locator("[data-map-filters] summary").click();
    await expect(page.getByLabel(map.filters.country, { exact: true })).toHaveValue("SN");
    await expect(page.getByLabel(map.filters.recent)).toBeChecked();

    await page.getByRole("button", { name: map.filters.reset }).click();
    await expect(page).toHaveURL(/\/fr\/carte$/);
  });
});

test.describe("recherche", () => {
  test("un pays de la liste amène la carte dessus", async ({ page }) => {
    const asked = await stubMap(page);
    await openMap(page);

    await page.getByRole("searchbox", { name: map.search.label }).fill("séné");
    await page.getByRole("button", { name: "Sénégal", exact: true }).click();

    await expect.poll(() => Number(asked.views.at(-1)!.get("zoom"))).toBeGreaterThan(4);
    const [west, south, east, north] = asked.views.at(-1)!.get("bbox")!.split(",").map(Number);
    expect(west).toBeLessThan(-14);
    expect(east).toBeGreaterThan(-14);
    expect(south).toBeLessThan(14.5);
    expect(north).toBeGreaterThan(14.5);
  });

  test("le service de lieux n'est interrogé qu'une fois la recherche validée, et par notre serveur", async ({ page }) => {
    const places: string[] = [];
    const outside: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("nominatim")) outside.push(request.url());
    });
    await stubMap(page);
    await page.route(/\/api\/map\/places\?/, (route) => {
      places.push(new URL(route.request().url()).searchParams.get("q")!);
      return route.fulfill({ json: { data: [{ name: "Abéné, Sénégal", box: [-16.8, 12.9, -16.7, 13] }] } });
    });
    await openMap(page);

    const field = page.getByRole("searchbox", { name: map.search.label });
    await field.fill("Abéné");
    await page.waitForTimeout(SETTLE_MS);
    expect(places).toEqual([]);

    await field.press("Enter");

    await expect(page.getByRole("button", { name: "Abéné, Sénégal" })).toBeVisible();
    expect(places).toEqual(["Abéné"]);
    expect(outside).toEqual([]);
  });

  test("la position n'est demandée qu'après un appui sur « Me situer »", async ({ page }) => {
    await page.addInitScript(() => {
      Object.assign(window, { positions: 0 });
      navigator.geolocation.getCurrentPosition = (found) => {
        (window as unknown as { positions: number }).positions += 1;
        found({ coords: { latitude: 12.92, longitude: -16.74, accuracy: 20 } } as GeolocationPosition);
      };
    });
    const asked = await stubMap(page);
    await openMap(page);
    const positions = () => page.evaluate(() => (window as unknown as { positions: number }).positions);
    expect(await positions()).toBe(0);

    await page.getByRole("button", { name: map.search.locate }).click();

    expect(await positions()).toBe(1);
    await expect.poll(() => asked.views.at(-1)!.get("zoom")).toBe("11");
  });
});

test.describe("mode économie de données", () => {
  test("aucune photo n'est téléchargée, et la requête demande des groupes", async ({ page }) => {
    const asked = await stubMap(page);
    await openMap(page);

    await saver(page).check();
    await expect.poll(() => asked.views.at(-1)!.get("saver")).toBe("1");
    await latest(page).click();
    await expect(page.getByRole("dialog")).toContainText("Awa Diatta");
    await page.waitForTimeout(SETTLE_MS);

    expect(asked.photos).toBe(0);
    await expect(page.getByRole("dialog").locator("img")).toHaveCount(0);
  });

  test("le choix est retenu d'une visite à l'autre", async ({ page }) => {
    const asked = await stubMap(page);
    await openMap(page);

    await saver(page).check();
    await page.reload();

    await expect(saver(page)).toBeChecked();
    await expect.poll(() => asked.views.at(-1)!.get("saver")).toBe("1");
  });

  for (const [name, connection] of [
    ["quand le téléphone économise ses données", { saveData: true }],
    ["en 2G", { effectiveType: "2g" }],
  ] as const) {
    test(`s'allume seul ${name}`, async ({ page }) => {
      await page.addInitScript((value) => {
        Object.defineProperty(navigator, "connection", { configurable: true, value });
      }, connection);
      await stubMap(page);

      await openMap(page);

      await expect(saver(page)).toBeChecked();
    });
  }
});

test.describe("hors connexion", () => {
  test("un bandeau le dit, et les groupes déjà vus restent", async ({ page, context }) => {
    await stubMap(page);
    await openMap(page);
    await expect(page.getByText(map.offline)).toBeHidden();

    await context.setOffline(true);

    await expect(page.getByText(map.offline)).toBeVisible();
    await zoomIn(page).click();
    await page.waitForTimeout(SETTLE_MS);
    await expect(page.locator('[data-map-marker="group"]')).toHaveCount(groups.items.length);
    await expect(page.getByText(map.error.title)).toBeHidden();

    await context.setOffline(false);
    await expect(page.getByText(map.offline)).toBeHidden();
  });
});

test.describe("accessibilité", () => {
  test("rien qu'axe refuse, fiche ouverte et filtres dépliés", async ({ page }) => {
    await stubMap(page);
    await openMap(page);

    await page.locator("[data-map-filters] summary").click();
    await latest(page).click();
    await expect(page.getByRole("dialog")).toContainText("Awa Diatta");

    await expectSoundScreen(page);
  });

  test("chaque marqueur se nomme et s'atteint au clavier", async ({ page }) => {
    await stubMap(page);
    await openMap(page);

    const markers = page.locator(".leaflet-marker-icon");
    await expect(markers).toHaveCount(2);
    for (const marker of await markers.all()) {
      await expect(marker).toHaveAttribute("tabindex", "0");
      await expect(marker).toHaveAttribute("role", "button");
      await expect(marker).toHaveAttribute("title", /Zoomer/);
    }
  });
});

test.describe("sur un téléphone", () => {
  test.beforeEach(({ viewport }) => {
    test.skip(viewport!.width >= 768, "Cibles mesurées à 375 px.");
  });

  test("les commandes et les marqueurs font au moins 48 px", async ({ page }) => {
    await stubMap(page);
    await openMap(page);

    const targets = [
      zoomIn(page),
      zoomOut(page),
      page.getByRole("button", { name: map.search.submit }),
      page.getByRole("button", { name: map.search.locate }),
      page.getByRole("searchbox", { name: map.search.label }),
      page.locator("[data-map-filters] summary"),
      saver(page).locator(".."),
      latest(page),
      ...(await page.locator(".leaflet-marker-icon").all()),
    ];
    for (const target of targets) {
      const box = (await target.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(48);
      expect(box.width).toBeGreaterThanOrEqual(48);
    }
  });
});

test.describe("l'aperçu de l'accueil", () => {
  test("ne charge ni carte, ni tuile, ni arbre avant d'entrer dans l'écran", async ({ page }) => {
    const asked = await stubMap(page);

    await page.goto("/fr", { waitUntil: "networkidle" });
    await page.waitForTimeout(SETTLE_MS);

    await expect(page.locator(".leaflet-container")).toHaveCount(0);
    expect(asked.tiles).toEqual([]);
    expect(asked.views).toEqual([]);

    await page.locator("[data-map-preview]").scrollIntoViewIfNeeded();

    await expect(page.locator("[data-map-preview] [data-map-marker]").first()).toBeVisible();
    expect(asked.tiles.length).toBeGreaterThan(0);
    expect(asked.views.map((query) => query.get("saver"))).toEqual(["1"]);
  });

  test("mène à la carte complète", async ({ page }) => {
    await stubMap(page);
    await page.goto("/fr");

    await page.getByRole("link", { name: home.map.open }).click();

    await expect(page).toHaveURL(/\/fr\/carte$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(map.heading);
  });
});

test.describe("avec la base", () => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");

  test("un arbre approuvé se trouve par sa ville, et sa fiche s'ouvre", async ({ page, baseURL }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Le trajet ne dépend pas de la taille de l'écran.");
    const city = `Essai ${randomUUID().slice(0, 8)}`;
    const account = await temporaryAccount(baseURL!);
    try {
      await plantFor(account.id, { status: "approved", city, message: "Un manguier pour l'école" });
      await openMap(page);

      await page.getByRole("searchbox", { name: map.search.label }).fill(city);
      await page.getByRole("button", { name: `${city}, Sénégal` }).click();
      await latest(page).filter({ hasText: city }).click();

      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText("Awa Diatta");
      await expect(dialog).toContainText("Un manguier pour l'école");
    } finally {
      await discard(account);
    }
  });
});
