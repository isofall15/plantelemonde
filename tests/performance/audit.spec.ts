// Audit : mesure chaque page et écrit le résultat dans test-results/performance.json et .md.
// Il ne juge rien ; les limites sont tenues par budgets.spec.ts.
import { mkdirSync, writeFileSync } from "node:fs";

import { test } from "@playwright/test";

import { sessionCookies, temporaryAccount, trustedClient } from "../e2e/helpers/session";

import { DEMO_ARTICLE, demoSheets } from "./helpers/demo";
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
  "/fr/mot-de-passe-oublie",
  "/fr/actualites",
  `/fr/actualites/${DEMO_ARTICLE}`,
  "/fr/marketplace",
  "/fr/sponsoring",
  "/fr/mentions-legales",
  "/fr/politique-de-confidentialite",
  "/en",
];

// L'espace personnel du compte d'essai, puis celui de l'administration.
const userPages = [
  "/fr/planter",
  "/fr/dashboard",
  "/fr/dashboard/plantations",
  "/fr/dashboard/messages",
  "/fr/dashboard/notifications",
  "/fr/dashboard/boutiques",
  "/fr/dashboard/parametres",
  "/fr/dashboard/sponsoring",
];
const adminPages = [
  "/fr/admin",
  "/fr/admin/plantations",
  "/fr/admin/boutiques",
  "/fr/admin/produits",
  "/fr/admin/utilisateurs",
  "/fr/admin/contenus/actualites",
  "/fr/admin/finances",
  "/fr/admin/journal",
  "/fr/admin/parametres",
];

test("mesure les pages sur un réseau faible", async ({ browser, baseURL }) => {
  test.setTimeout(1_800_000);
  const measures: Measure[] = [];
  for (const path of [...publicPages, ...Object.values(await demoSheets())]) {
    measures.push(await measurePage(browser, baseURL!, path, { requireQuiet: false }));
  }
  const cookies = await sessionCookies("user", baseURL!);
  for (const path of userPages) measures.push(await measurePage(browser, baseURL!, path, { cookies, requireQuiet: false }));
  const admin = await temporaryAccount(baseURL!);
  try {
    const granted = await trustedClient().from("user_roles").insert({ user_id: admin.id, role: "admin" });
    if (granted.error) throw new Error(`Rôle d'essai impossible : ${granted.error.message}`);
    for (const path of adminPages) {
      measures.push(await measurePage(browser, baseURL!, path, { cookies: admin.cookies, requireQuiet: false }));
    }
  } finally {
    await admin.remove();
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
