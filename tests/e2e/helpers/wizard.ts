// Les gestes de l'assistant « Planter un arbre », communs aux tests avec et sans réseau.
import { expect, type Page } from "@playwright/test";
import sharp from "sharp";

import { messages } from "./pages";

const t = messages.fr.plant;

const gpsExif = {
  IFD0: { Make: "AppareilDeTest" },
  IFD3: { GPSLatitudeRef: "N", GPSLatitude: "12/1 55/1 24/1", GPSLongitudeRef: "W", GPSLongitude: "16/1 44/1 35/1" },
};

export function photoFile() {
  return sharp({
    create: {
      width: 2400,
      height: 1800,
      channels: 3,
      background: "#1e8232",
      noise: { type: "gaussian", mean: 120, sigma: 12 },
    },
  })
    .withExif(gpsExif)
    .jpeg({ quality: 95 })
    .toBuffer()
    .then((buffer) => ({ name: "arbre.jpg", mimeType: "image/jpeg", buffer }));
}

export const heading = (page: Page, name: string) => page.getByRole("heading", { level: 2, name });
export const button = (page: Page, name: string) => page.locator("main").getByRole("button", { name, exact: true });
export const next = (page: Page) => button(page, t.next).click();
export const back = (page: Page) => button(page, t.back).click();

export async function choosePhoto(page: Page) {
  await page.locator('input[type="file"]:not([capture])').setInputFiles(await photoFile());
  await expect(page.getByRole("img", { name: t.photo.alt })).toBeVisible({ timeout: 30_000 });
}

export async function writePosition(page: Page, latitude: string, longitude: string) {
  // Dans la page seulement : l'en-tête d'une personne connectée a aussi un <details>.
  const manual = page.locator("main details");
  if ((await manual.getAttribute("open")) === null) await page.getByText(t.position.manual).click();
  await page.getByLabel(t.position.latitude).fill(latitude);
  await page.getByLabel(t.position.longitude).fill(longitude);
}

export async function chooseBaobab(page: Page) {
  await page.getByLabel(t.tree.search).fill("baob");
  await page.getByText("Baobab", { exact: true }).click();
}
