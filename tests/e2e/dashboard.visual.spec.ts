import { expect, test } from "@playwright/test";

import { SIGNED_IN_COOKIE } from "../../src/lib/auth/session-hint";
import { writeDiannah } from "./helpers/captures";
import { localSupabase, temporaryAccount, trustedClient } from "./helpers/session";
import { discard, plantFor } from "./helpers/trees";

// Une capture par projet Playwright, donc à 375, 768 et 1280 px.
// Le rendu des polices change d'un système à l'autre : les références ne valent que sous Linux.
test.skip(process.platform !== "linux", "Références produites et comparées sous Linux, dans la CI.");

test("l'espace personnel correspond à sa référence visuelle", { tag: "@visual" }, async ({ page, context, baseURL }) => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");
  test.setTimeout(120_000);

  const account = await temporaryAccount(baseURL!);
  try {
    // Toutes les dates affichées sont fixées : la capture ne doit pas changer d'un jour à l'autre.
    const plantedOn = "2026-11-20";
    const approved = await plantFor(account.id, { status: "approved", photo: true, plantedOn, minutesAgo: 300 });
    await plantFor(account.id, { city: "Diannah", photo: true, plantedOn, minutesAgo: 60 });
    const toFix = await plantFor(account.id, {
      status: "rejected",
      correction: true,
      city: "Abéné",
      photo: true,
      plantedOn,
      minutesAgo: 10,
    });
    const { error } = await trustedClient()
      .from("notifications")
      .insert([
        {
          user_id: account.id,
          type: "plantation.correction_requested",
          payload: { plantation_id: toFix },
          is_read: false,
          created_at: "2026-11-22T10:00:00Z",
        },
        {
          user_id: account.id,
          type: "plantation.approved",
          payload: { plantation_id: approved },
          is_read: true,
          created_at: "2026-11-21T10:00:00Z",
        },
      ]);
    expect(error).toBeNull();

    // Avec le témoin qu'une vraie connexion pose : c'est lui qui fait afficher la personne dans l'en-tête.
    await context.addCookies([...account.cookies, { name: SIGNED_IN_COOKIE, value: "1", url: baseURL! }]);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/fr/dashboard", { waitUntil: "networkidle" });
    // L'en-tête apprend qui est là après le chargement : sans l'attendre, la capture montrerait un visiteur.
    await expect(page.locator("header [data-account-menu] summary")).toContainText("Awa");
    await page.evaluate(async () => {
      for (const image of document.images) image.loading = "eager";
      await document.fonts.ready;
      await Promise.all([...document.images].filter((image) => image.checkVisibility()).map((image) => image.decode()));
    });

    // La barre du bas est fixe : avec une fenêtre aussi haute que la page, elle ne masque rien.
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: page.viewportSize()!.width, height });

    await writeDiannah(page);
    await expect(page).toHaveScreenshot("espace-personnel.png", { fullPage: true, animations: "disabled" });
  } finally {
    await discard(account);
  }
});
