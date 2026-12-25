// Références visuelles de la fiche d'un arbre et de la page des nouvelles : des comptes, des dates
// et des textes fixes. La photo de test est du bruit, elle est donc masquée.
import { expect, test, type Page } from "@playwright/test";

import { SIGNED_IN_COOKIE } from "../../src/lib/auth/session-hint";
import { writeDiannah } from "./helpers/captures";
import { localSupabase, temporaryAccount, trustedClient } from "./helpers/session";
import { discard, plantFor, type Account } from "./helpers/trees";

test.skip(process.platform !== "linux", "Références produites et comparées sous Linux, dans la CI.");
test.use({ bypassCSP: true });

const WHEN = "2026-12-01T10:00:00.000Z";

let planter: Account;
let friend: Account;
let tree: string;

test.beforeEach(async ({ baseURL }) => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");
  [planter, friend] = await Promise.all([temporaryAccount(baseURL!), temporaryAccount(baseURL!)]);
  tree = await plantFor(planter.id, {
    status: "approved",
    photo: "public",
    plantedOn: "2026-11-30",
    declaredAt: WHEN,
    message: "Un manguier pour l’école",
  });
  const db = trustedClient();
  const commented = await db.rpc("add_comment", {
    p_actor_id: friend.id,
    p_plantation_id: tree,
    p_content: "Quel bel arbre, bon courage !",
  });
  if (commented.error) throw new Error(`Commentaire de test impossible : ${commented.error.message}`);
  await db.rpc("toggle_reaction", { p_actor_id: friend.id, p_plantation_id: tree, p_type: "bravo" });
  await db.from("comments").update({ created_at: WHEN }).eq("plantation_id", tree);
});

test.afterEach(async () => {
  if (planter) await Promise.all([discard(planter), discard(friend)]);
});

// La CI compte les appels `toHaveScreenshot` pour savoir combien de références il faut : il y en a
// un écrit par capture, et cette fonction ne fait que préparer la page.
async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  // La barre du bas est fixe : avec une fenêtre aussi haute que la page, elle ne masque rien.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: page.viewportSize()!.width, height });
}

const options = { fullPage: true, animations: "disabled" } as const;

test("la fiche d'un arbre correspond à sa référence visuelle", { tag: "@visual" }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/fr/galerie/arbre/${tree}`);
  await page.locator("[data-comments]").scrollIntoViewIfNeeded();
  await expect(page.locator("[data-comment]")).toHaveCount(1);
  await expect(page.locator('[data-reaction="bravo"] [data-reaction-count]')).toHaveText("1");
  await settle(page);
  await writeDiannah(page);
  await expect(page).toHaveScreenshot("fiche-arbre.png", { ...options, mask: [page.locator("main article img")] });
});

test("la page des nouvelles correspond à sa référence visuelle", { tag: "@visual" }, async ({ context, page, baseURL }) => {
  // Deux heures distinctes, sinon la liste départage les deux nouvelles par leur identifiant, tiré
  // au hasard : la référence changerait d'un passage à l'autre.
  for (const [type, at] of [["reaction.received", WHEN], ["comment.received", "2026-12-01T10:05:00.000Z"]]) {
    const { error } = await trustedClient().from("notifications").update({ created_at: at }).eq("user_id", planter.id).eq("type", type);
    if (error) throw new Error(`Date des nouvelles impossible à fixer : ${error.message}`);
  }
  await context.addCookies([...planter.cookies, { name: SIGNED_IN_COOKIE, value: "1", url: baseURL! }]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/fr/dashboard/notifications", { waitUntil: "networkidle" });
  await expect(page.locator("[data-bell-count]")).toBeVisible();
  await settle(page);
  await writeDiannah(page);
  await expect(page).toHaveScreenshot("nouvelles.png", options);
});
