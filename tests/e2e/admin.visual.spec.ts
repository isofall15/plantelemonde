import { expect, test } from "@playwright/test";

import { SIGNED_IN_COOKIE } from "../../src/lib/auth/session-hint";
import { writeDiannah } from "./helpers/captures";
import { localSupabase, temporaryAccount, trustedClient } from "./helpers/session";
import { discard, plantFor, type Account } from "./helpers/trees";

// Une capture par projet Playwright, donc à 375, 768 et 1280 px.
// Le rendu des polices change d'un système à l'autre : les références ne valent que sous Linux.
test.skip(process.platform !== "linux", "Références produites et comparées sous Linux, dans la CI.");

// Un pays par taille d'écran : les trois projets tournent en même temps sur la même base.
const countries: Record<string, string> = { mobile: "KI", tablet: "MH", desktop: "PW" };

test("la file de modération correspond à sa référence visuelle", { tag: "@visual" }, async ({ page, context, baseURL }, testInfo) => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");
  test.setTimeout(120_000);

  const country = countries[testInfo.project.name]!;
  const accounts: Account[] = [];
  try {
    const planter = await temporaryAccount(baseURL!);
    accounts.push(planter);
    const moderator = await temporaryAccount(baseURL!);
    accounts.push(moderator);
    const granted = await trustedClient().from("user_roles").insert({ user_id: moderator.id, role: "moderator" });
    expect(granted.error).toBeNull();

    // Toutes les dates affichées sont fixées : la capture ne doit pas changer d'un jour à l'autre.
    const plantedOn = "2026-11-20";
    await plantFor(planter.id, { country, city: "Kafountine", photo: true, plantedOn, declaredAt: "2026-11-20T09:00:00Z" });
    const doubtful = await plantFor(planter.id, { country, city: "Diannah", photo: true, plantedOn, declaredAt: "2026-11-21T09:00:00Z" });
    await plantFor(planter.id, { country, city: "Abéné", plantedOn, declaredAt: "2026-11-22T09:00:00Z" });
    const marked = await trustedClient().from("plantations").update({ review_reasons: ["country_mismatch"] }).eq("id", doubtful);
    expect(marked.error).toBeNull();

    // Avec le témoin qu'une vraie connexion pose : c'est lui qui fait afficher la personne dans l'en-tête.
    await context.addCookies([...moderator.cookies, { name: SIGNED_IN_COOKIE, value: "1", url: baseURL! }]);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/fr/admin/plantations?pays=${country}`, { waitUntil: "networkidle" });
    // L'en-tête apprend qui est là après le chargement : sans l'attendre, la capture montrerait un visiteur.
    await expect(page.locator("header [data-account-menu] summary")).toContainText("Awa");
    await expect(page.locator("main [data-plantation]")).toHaveCount(3);
    await page.evaluate(async () => {
      for (const image of document.images) image.loading = "eager";
      await document.fonts.ready;
      await Promise.all([...document.images].filter((image) => image.checkVisibility()).map((image) => image.decode()));
    });

    // La barre du bas est fixe : avec une fenêtre aussi haute que la page, elle ne masque rien.
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: page.viewportSize()!.width, height });

    await writeDiannah(page);
    await expect(page).toHaveScreenshot("administration-file.png", { fullPage: true, animations: "disabled" });
  } finally {
    for (const account of accounts) await discard(account);
  }
});
