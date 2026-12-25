// Les budgets de performance tenus dans un navigateur, en « 3G lente », sur un build qui contient le
// jeu de démonstration. Les valeurs sont dans src/constants/performance-budget.ts.
import { expect, test } from "@playwright/test";

import { performanceBudget as budget } from "../../src/constants/performance-budget";
import { messages } from "../e2e/helpers/pages";
import { sessionCookies } from "../e2e/helpers/session";

import { demoSheets } from "./helpers/demo";
import { measurePage, table, type Measure } from "./helpers/measure";

const measured: Measure[] = [];
const keep = (measure: Measure) => {
  measured.push(measure);
  return measure;
};

test.describe.configure({ timeout: 240_000 });

/** La mesure du milieu, sur cinq : d'une fois à l'autre, le LCP varie de plusieurs centaines de ms. */
async function median(measure: () => Promise<Measure>): Promise<Measure> {
  const runs: Measure[] = [];
  for (let run = 0; run < 5; run++) runs.push(await measure());
  console.log(`${runs[0]!.path} : LCP ${runs.map((one) => one.lcpMs).join(", ")} ms`);
  return runs.sort((left, right) => left.lcpMs - right.lcpMs)[2]!;
}
test.afterAll(() => console.log(table(measured)));

/** Les demandes faites d'avance par les liens : aucune ne doit partir avant que l'on touche. */
const prefetched = (measure: Measure) => measure.urls.filter((url) => url.includes("_rsc="));

test("l'accueil tient ses budgets", async ({ browser, baseURL }) => {
  const home = keep(await median(() => measurePage(browser, baseURL!, "/fr")));

  expect.soft(home.lcpMs, "LCP").toBeLessThan(budget.lcpMs);
  expect.soft(home.cls, "CLS").toBeLessThan(budget.cls);
  expect.soft(home.total, "poids total").toBeLessThanOrEqual(budget.homeTotalBytes);
  expect.soft(prefetched(home)).toEqual([]);
});

test("la galerie charge sa première page sous son budget", async ({ browser, baseURL }) => {
  const gallery = keep(await median(() => measurePage(browser, baseURL!, "/fr/galerie")));
  const saver = keep(await measurePage(browser, baseURL!, "/fr/galerie", { saveData: true }));

  expect.soft(gallery.lcpMs, "LCP").toBeLessThan(budget.lcpMs);
  expect.soft(gallery.cls, "CLS").toBeLessThan(budget.cls);
  expect.soft(gallery.total, "poids total").toBeLessThanOrEqual(budget.galleryTotalBytes);
  expect.soft(gallery.urls.filter((url) => url.includes("-960.webp")), "photos de 960 px sur un téléphone").toEqual([]);
  expect.soft(prefetched(gallery)).toEqual([]);
  expect.soft(saver.total, "en économie de données").toBeLessThanOrEqual(budget.gallerySaverTotalBytes);
});

test("les fiches, la boutique et le marketplace ne prennent que la petite photo sur un téléphone", async ({ browser, baseURL }) => {
  const sheets = await demoSheets();
  for (const path of [sheets.tree, sheets.product, sheets.shop, "/fr/marketplace"]) {
    const sheet = keep(await measurePage(browser, baseURL!, path));
    expect.soft(sheet.urls.filter((url) => url.includes("-960.webp")), `photo de 960 px sur ${path}`).toEqual([]);
    expect.soft(sheet.urls.filter((url) => url.includes("-480.webp")), `photo absente de ${path}`).not.toEqual([]);
    expect.soft(sheet.cls, "CLS").toBeLessThan(budget.cls);
  }
});

test("l'assistant de plantation s'affiche vite, sans sauter", async ({ browser, baseURL }) => {
  const cookies = await sessionCookies("user", baseURL!);
  const wizard = keep(
    await measurePage(browser, baseURL!, "/fr/planter", {
      cookies,
      ready: (page) => page.getByRole("heading", { name: messages.fr.plant.photo.title }).waitFor(),
    }),
  );

  expect.soft(wizard.readyMs, "première étape affichée").toBeLessThan(budget.wizardReadyMs);
  expect.soft(wizard.cls, "CLS").toBeLessThan(budget.cls);
});

test("la page des partenaires ne saute pas", async ({ browser, baseURL }) => {
  expect(keep(await measurePage(browser, baseURL!, "/fr/partenaires")).cls).toBeLessThan(budget.cls);
});
