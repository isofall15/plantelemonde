// Une carte aux réponses fixes : fond de carte, arbres, fiches et listes sont servis par le test.
// Ni le réseau ni le contenu de la base ne changent ce qui s'affiche.
import { expect, type Page } from "@playwright/test";
import sharp from "sharp";

export const treeId = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a11";

const latest = [[treeId, 4, null, "SN", "Kafountine", "2026-12-10"]];

/** Deux groupes, assez éloignés pour ne pas se recouvrir au zoom de départ. */
export const groups = {
  mode: "cells",
  total: 94,
  items: [
    [-30, 13, 82],
    [10, 12, 12],
  ],
  latest,
};

/** Un arbre seul, au centre de la carte de départ. */
export const points = { mode: "points", total: 1, items: [[treeId, -10, 14]], latest };

export const tree = {
  id: treeId,
  treeType: 4,
  other: null,
  country: "SN",
  city: "Kafountine",
  plantedOn: "2026-12-10",
  message: "Pour ma fille",
  planter: "Awa Diatta",
  planterId: "2f1c9d0e-3b5a-4c7d-8e9f-0a1b2c3d4e5f",
  photo: { src: "/photo-de-test.png", width: 480, height: 360 },
};

const references = {
  countries: {
    countries: [
      { code: "BR", name: "Brésil", continent: "SA" },
      { code: "SN", name: "Sénégal", continent: "AF" },
    ],
    continents: { AF: "Afrique", SA: "Amérique du Sud" },
  },
  trees: [{ id: 4, name: "Manguier" }],
};

let square: Promise<Buffer> | undefined;
const tile = () =>
  (square ??= sharp({ create: { width: 256, height: 256, channels: 3, background: "#dcebe2" } }).png().toBuffer());

type Stubs = { view?: unknown; tree?: unknown };

/** Pose les réponses fixes, et rend ce que la page a demandé. */
export async function stubMap(page: Page, stubs: Stubs = {}) {
  const asked = { views: [] as URLSearchParams[], tiles: [] as string[], photos: 0 };
  const json = (data: unknown) => ({ json: { data } });

  await page.route(/tile\.openstreetmap\.org/, async (route) => {
    asked.tiles.push(route.request().url());
    await route.fulfill({ contentType: "image/png", body: await tile() });
  });
  await page.route("**/photo-de-test.png", async (route) => {
    asked.photos += 1;
    await route.fulfill({ contentType: "image/png", body: await tile() });
  });
  await page.route(/\/api\/map\/plantations\?/, (route) => {
    asked.views.push(new URL(route.request().url()).searchParams);
    return route.fulfill(json(stubs.view ?? groups));
  });
  await page.route(/\/api\/map\/plantations\/[^/?]+$/, (route) => route.fulfill(json(stubs.tree ?? tree)));
  await page.route(/\/api\/map\/cities\?/, (route) => route.fulfill(json([])));
  await page.route(/\/api\/references\/countries\?/, (route) => route.fulfill(json(references.countries)));
  await page.route(/\/api\/references\/tree-types\?/, (route) => route.fulfill(json(references.trees)));
  return asked;
}

/** Ouvre la carte et attend ses arbres. */
export async function openMap(page: Page, path = "/fr/carte") {
  await page.goto(path);
  await expect(page.locator('[data-map][data-map-status="ready"]')).toBeVisible();
}
