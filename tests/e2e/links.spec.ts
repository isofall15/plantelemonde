import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

import { answersOnceReread } from "./helpers/links";
import { privatePages, publicPages } from "./helpers/pages";
import { localSupabase, useSession } from "./helpers/session";

const pages = [...publicPages, ...privatePages];

/**
 * L’accueil et la galerie sont relus chaque minute : ils peuvent encore citer un compte ou un arbre
 * qu’un autre test vient d’effacer, dont la page répond alors 404, comme prévu. Le profil d’un compte
 * toujours visible et la fiche d’un arbre toujours publié, eux, ne doivent jamais manquer.
 */
const erasable = [
  { path: /\/(?:profil|profile)\/([0-9a-f-]{36})$/, view: "public_profiles" },
  { path: /\/(?:galerie\/arbre|gallery\/tree)\/([0-9a-f-]{36})$/, view: "public_plantations" },
] as const;

async function isErased(url: string): Promise<boolean> {
  const supabase = localSupabase();
  for (const { path, view } of erasable) {
    const id = url.match(path)?.[1];
    if (!id || !supabase) continue;
    const visitor = createClient(supabase.url, supabase.anonKey);
    const { data, error } = await visitor.from(view).select("id").eq("id", id).maybeSingle();
    return !error && !data;
  }
  return false;
}

test.describe("aucun lien mort", () => {
  for (const { path, account } of pages) test.describe(() => {
    useSession(account);

    test(`tous les liens internes de ${path} répondent`, async ({ page, request, baseURL }, testInfo) => {
      // Les liens sont les mêmes à toutes les tailles : ceux qu'un écran cache sont dans le HTML.
      test.skip(testInfo.project.name !== "desktop", "Vérifié une fois, les liens ne dépendent pas de la taille.");

      await page.goto(path);
      const hrefs = await page
        .locator("a[href]")
        .evaluateAll((links) => (links as HTMLAnchorElement[]).map((link) => link.href));

      const internal = [...new Set(hrefs.filter((href) => href.startsWith(`${baseURL}/`)).map((href) => href.split("#")[0]!))];
      expect(internal.length).toBeGreaterThan(10);

      const dead: string[] = [];
      for (const href of internal) {
        const response = await request.get(href);
        if (response.status() < 400 || (response.status() === 404 && (await isErased(href)))) continue;
        // Une page numérotée de la galerie peut être en retard d’une relecture (helpers/links.ts).
        if (response.status() === 404 && (await answersOnceReread({ page, request }, path, href))) continue;
        dead.push(`${response.status()} ${href}`);
      }
      expect(dead).toEqual([]);

      // Aucun lien postiche (« # », vide ou en javascript:).
      const fake = await page
        .locator("a")
        .evaluateAll((links) =>
          links.map((link) => link.getAttribute("href") ?? "").filter((href) => /^(?:#?$|javascript:)/i.test(href)),
        );
      expect(fake).toEqual([]);
    });
  });
});

test.describe("tous les boutons visibles sont cliquables", () => {
  for (const { path, account } of pages) test.describe(() => {
    useSession(account);

    test(path, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(path);

      // Liens et boutons réellement affichés à cette taille ; le menu fermé n'en fait pas partie.
      const targets = page.locator(
        "header :is(a, button):visible, main :is(a, button):visible, footer :is(a, button):visible, nav[data-site-chrome] a:visible",
      );
      const count = await targets.count();
      expect(count).toBeGreaterThan(5);

      // `trial` vérifie que l'élément est visible, stable, actif et non recouvert, sans cliquer.
      for (let index = 0; index < count; index++) {
        await targets.nth(index).click({ trial: true, timeout: 10_000 });
      }
    });
  });
});
