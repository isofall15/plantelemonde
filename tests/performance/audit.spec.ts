// Audit : mesure chaque page et écrit le résultat dans test-results/performance.json et .md.
// Il ne juge rien ; les limites sont tenues par budgets.spec.ts.
import { mkdirSync, writeFileSync } from "node:fs";

import { test } from "@playwright/test";

import { sessionCookies } from "../e2e/helpers/session";

import { measurePage, slow3g, table, type Measure } from "./helpers/measure";

const publicPages = [
  "/fr",
  "/fr/galerie",
  "/fr/carte",
  "/fr/statistiques",
  "/fr/a-propos",
  "/fr/partenaires",
  "/fr/contact",
  "/fr/connexion",
  "/fr/inscription",
  "/en",
];

test("mesure les pages sur un réseau faible", async ({ browser, baseURL }) => {
  test.setTimeout(900_000);
  const measures: Measure[] = [];
  for (const path of publicPages) measures.push(await measurePage(browser, baseURL!, path, { requireQuiet: false }));
  const cookies = await sessionCookies("user", baseURL!);
  for (const path of ["/fr/planter", "/fr/dashboard"]) {
    measures.push(await measurePage(browser, baseURL!, path, { cookies, requireQuiet: false }));
  }

  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/performance.json", JSON.stringify({ profile: slow3g, measures }, null, 2));
  const warnings = measures
    .filter(({ neverQuiet }) => neverQuiet.length > 0)
    .map(({ path, neverQuiet }) => `\n**Réseau jamais calme sur ${path}** : ${neverQuiet.join(", ")}`);
  const report = [table(measures), ...warnings].join("\n");
  writeFileSync("test-results/performance.md", `${report}\n`);
  console.log(report);
});
