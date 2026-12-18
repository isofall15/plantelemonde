// La galerie et les profils publics, sur le build de production. La page d'aperçu a des arbres fixes ;
// le dernier groupe fait les trajets entiers avec la base locale, chaque test avec son propre compte.
import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { galleryImageBudgetBytes, galleryLimits } from "../../src/constants/gallery";
import { messages } from "./helpers/pages";
import { expectSoundScreen } from "./helpers/screens";
import { localSupabase, temporaryAccount, trustedClient } from "./helpers/session";
import { discard, plantFor, type Account } from "./helpers/trees";

const t = messages.fr.gallery;
const p = messages.fr.publicProfile;
const cards = (page: Page) => page.locator("[data-gallery-card]");
const search = (page: Page) => page.getByRole("searchbox", { name: t.search.label });
const more = (page: Page) => page.locator("[data-gallery-more]");

test.beforeEach(async ({ page }) => {
  // Sans animation d'entrée : axe mesurerait les contrastes sur des textes à demi transparents.
  await page.emulateMedia({ reducedMotion: "reduce" });
});

/** Les colonnes de la grille, comptées d'après la position des cartes. */
async function columns(page: Page) {
  return cards(page).evaluateAll((items) => new Set(items.map((item) => Math.round(item.getBoundingClientRect().left))).size);
}

test.describe("la page, avec des arbres fixes", () => {
  test("a son titre, sa recherche, ses filtres et douze cartes, sans débordement ni violation axe", async ({ page }) => {
    await page.goto("/fr/styleguide/galerie");

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.heading);
    await expect(page.getByText(t.approved)).toBeVisible();
    await expect(search(page)).toBeVisible();
    await expect(page.locator("summary", { hasText: t.filters.title })).toBeVisible();
    await expect(cards(page)).toHaveCount(galleryLimits.pageSize);
    await expectSoundScreen(page);
  });

  test("compte 1 colonne sous 768 px, puis 2, 3 et 4", async ({ page, viewport }) => {
    await page.goto("/fr/styleguide/galerie");
    await expect(cards(page)).toHaveCount(12);
    const width = viewport!.width;

    expect(await columns(page)).toBe(width < 768 ? 1 : width < 1024 ? 2 : width < 1280 ? 3 : 4);
  });

  test("garde la photo en 4/3, la carte aux coins de 16 px, et tout le texte dans la carte", async ({ page }) => {
    await page.goto("/fr/styleguide/galerie");
    const card = cards(page).first();

    const photo = await card.locator("img").first().evaluate((image) => {
      const box = image.parentElement!.getBoundingClientRect();
      return box.width / box.height;
    });
    expect(photo).toBeCloseTo(4 / 3, 1);
    expect(await card.locator("article").evaluate((node) => getComputedStyle(node).borderTopLeftRadius)).toBe("16px");

    // Le long message d'un arbre est coupé à 4 lignes : la carte ne grandit pas sans limite.
    const long = cards(page).filter({ hasText: "Je plante cet arbre pour ma fille" }).first();
    const lines = await long.locator("p.line-clamp-4").evaluate((node) => {
      const style = getComputedStyle(node);
      return node.getBoundingClientRect().height / parseFloat(style.lineHeight);
    });
    expect(lines).toBeLessThanOrEqual(4.05);
  });

  test("charge la première photo en priorité et les autres au défilement", async ({ page }) => {
    await page.goto("/fr/styleguide/galerie");
    const loading = await page.locator("[data-gallery-card] article > div img").evaluateAll((list) =>
      list.map((image) => [image.getAttribute("loading"), image.getAttribute("fetchpriority")]),
    );

    expect(loading).toHaveLength(12);
    expect(loading[0]).toEqual(["eager", "high"]);
    expect(loading.slice(1).every(([mode, priority]) => mode === "lazy" && priority === null)).toBe(true);
  });

  test("n'annonce pas sa première photo aux pages qui y mènent", async ({ page, request }) => {
    // Un lien visible est anticipé : le navigateur lit la réponse « RSC » de la page, et y lit aussi
    // les images à précharger. La première photo n'y est pas, sinon chaque page du site la téléchargerait
    // en grande taille, galerie ou pas. Dans le HTML de la page elle-même, elle reste prioritaire.
    const payload = await request.get("/fr/styleguide/galerie", { headers: { RSC: "1" } });
    const hints = (await payload.text()).split("\n").filter((line) => line.startsWith(":HL[") && line.includes('"image"'));

    expect(payload.status()).toBe(200);
    expect(hints.filter((hint) => hint.includes("/images/styleguide/"))).toEqual([]);

    await page.goto("/fr/styleguide/galerie");
    await expect(page.locator('link[rel="preload"][as="image"][fetchpriority="high"]')).toHaveCount(1);
  });

  test("laisse le choix de la miniature au navigateur, d'après les colonnes de la grille", async ({ page }) => {
    await page.goto("/fr/styleguide/galerie");
    const image = page.locator("[data-gallery-card] article > div img").first();

    // Sur téléphone, 150 px annoncés : un écran dense prend la photo de 480 px, pas celle de 960 (D-085).
    await expect(image).toHaveAttribute("sizes", "(min-width: 1280px) 25vw, (min-width: 1024px) 33vw, (min-width: 768px) 50vw, 150px");
    await expect(image).toHaveAttribute("srcset", /480w, .+ 960w$/);
  });

  test("« Voir plus » est un lien vers la page suivante, que les moteurs de recherche suivent", async ({ page }) => {
    await page.goto("/fr/styleguide/galerie");

    await expect(more(page)).toHaveAttribute("href", "/fr/galerie/page/2");
    await expect(more(page)).toHaveAttribute("rel", "next");
    await expect(more(page)).toHaveText(t.more.label);
  });

  test("« Voir plus » ajoute les arbres suivants sans quitter la page, et les annonce", async ({ page }) => {
    const asked: URL[] = [];
    const extra = Array.from({ length: 3 }, (_, index) => ({
      id: `0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7b0${index}`,
      tree: `Arbre ajouté ${index + 1}`,
      country: "Sénégal",
      city: null,
      plantedOn: "2026-11-30",
      message: null,
      planter: null,
      photo: {
        thumbnail: { src: "/images/styleguide/arbre.svg", width: 480 },
        medium: { src: "/images/styleguide/arbre.svg", width: 960 },
        width: 480,
        height: 360,
        color: null,
      },
    }));
    await page.route("**/api/gallery?**", (route) => {
      asked.push(new URL(route.request().url()));
      return route.fulfill({ json: { data: { items: extra, nextCursor: null } } });
    });
    await page.goto("/fr/styleguide/galerie");
    await expect(cards(page)).toHaveCount(12);

    await more(page).click();

    await expect(cards(page)).toHaveCount(15);
    await expect(page).toHaveURL(/\/fr\/styleguide\/galerie$/);
    await expect(cards(page).nth(12)).toBeFocused();
    await expect(page.getByText("3 arbres de plus affichés")).toBeAttached();
    await expect(more(page)).toHaveCount(0);
    expect(asked).toHaveLength(1);
    expect(asked[0]!.searchParams.get("locale")).toBe("fr");
    expect(asked[0]!.searchParams.get("cursor")).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  test("dit l'échec de « Voir plus » et permet de réessayer", async ({ page }) => {
    let failing = true;
    await page.route("**/api/gallery?**", (route) =>
      failing
        ? route.fulfill({ status: 500, json: { error: { code: "INTERNAL" } } })
        : route.fulfill({ json: { data: { items: [], nextCursor: null } } }),
    );
    await page.goto("/fr/styleguide/galerie");

    const alert = page.locator("[data-gallery-feed]").getByRole("alert");

    await more(page).click();
    await expect(alert).toContainText(t.error.title);
    failing = false;
    await page.getByRole("button", { name: t.error.retry }).click();

    await expect(alert).toHaveCount(0);
    await expect(cards(page)).toHaveCount(12);
  });

  test("sans réseau, un bandeau le dit et les arbres déjà chargés restent", async ({ page, context }) => {
    await page.goto("/fr/styleguide/galerie");
    await expect(page.getByText(t.offline)).toBeHidden();

    await context.setOffline(true);
    await expect(page.getByText(t.offline)).toBeVisible();
    await expect(cards(page)).toHaveCount(12);

    await context.setOffline(false);
    await expect(page.getByText(t.offline)).toBeHidden();
  });

  test("filtre sans recharger la page : l'adresse garde la sélection, « Effacer » la retire", async ({ page }) => {
    const asked: URLSearchParams[] = [];
    await page.route("**/api/gallery?**", (route) => {
      asked.push(new URL(route.request().url()).searchParams);
      return route.fulfill({ json: { data: { items: [], nextCursor: null } } });
    });
    await page.goto("/fr/styleguide/galerie");

    await search(page).fill("baobab");
    await search(page).press("Enter");

    await expect(page).toHaveURL(/\/fr\/styleguide\/galerie\?q=baobab$/);
    await expect(page.getByRole("heading", { name: t.empty.filtered.title })).toBeVisible();
    expect(asked.map((query) => query.get("q"))).toEqual(["baobab"]);
    expect(asked[0]!.get("cursor")).toBeNull();

    await page.locator("summary", { hasText: t.filters.title }).click();
    await page.getByRole("button", { name: t.filters.reset }).click();

    await expect(page).toHaveURL(/\/fr\/styleguide\/galerie$/);
    await expect(cards(page)).toHaveCount(12);
  });

  test("n'envoie pas une recherche d'une seule lettre", async ({ page }) => {
    let calls = 0;
    await page.route("**/api/gallery?**", (route) => {
      calls += 1;
      return route.fulfill({ json: { data: { items: [], nextCursor: null } } });
    });
    await page.goto("/fr/styleguide/galerie");

    await search(page).fill("b");
    await search(page).press("Enter");
    await page.waitForTimeout(500);

    expect(calls).toBe(0);
    await expect(page).toHaveURL(/\/fr\/styleguide\/galerie$/);
  });

  test("se lit au clavier : recherche, filtres, « Voir plus » et planteurs se parcourent avec Tab", async ({ page }) => {
    await page.goto("/fr/styleguide/galerie");
    await search(page).focus();

    const stops: string[] = [];
    for (let step = 0; step < 3; step++) {
      await page.keyboard.press("Tab");
      stops.push(await page.evaluate(() => document.activeElement?.tagName ?? ""));
    }

    // Le bouton de recherche, le panneau des filtres, puis le planteur de la première carte.
    expect(stops).toEqual(["BUTTON", "SUMMARY", "A"]);
  });

  test("est la même en anglais, avec ses adresses traduites", async ({ page }) => {
    await page.goto("/en/styleguide/galerie");

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(messages.en.gallery.heading);
    await expect(more(page)).toHaveAttribute("href", "/en/gallery/page/2");
    await expect(page.getByRole("link", { name: "Awa Diatta" }).first()).toHaveAttribute("href", /^\/en\/profile\//);
  });
});

test.describe("les adresses", () => {
  test("les sélections ne s'indexent pas, mais leurs liens sont suivis ; la galerie seule et ses pages, si", async ({
    request,
  }) => {
    const robots = async (path: string) => (await request.get(path)).headers()["x-robots-tag"];

    for (const path of [
      "/fr/galerie?country=SN",
      "/fr/galerie?continent=AF",
      "/fr/galerie?tree=4",
      "/fr/galerie?q=baobab",
      "/fr/galerie?sort=old",
      "/en/gallery?country=SN&sort=old",
    ]) {
      expect(await robots(path), path).toBe("noindex, follow");
    }
    for (const path of ["/fr/galerie", "/en/gallery", "/fr/galerie?utm_source=x", "/fr/styleguide/profil"]) {
      expect(await robots(path), path).toBeUndefined();
    }
  });

  test("une page numérotée ne s'ouvre qu'entre 2 et 50", async ({ request }) => {
    for (const page of ["0", "1", "51", "abc", "02", "-2", "1e1"]) {
      expect((await request.get(`/fr/galerie/page/${page}`)).status(), page).toBe(404);
    }
  });

  test("un profil dont l'identifiant n'en est pas un n'existe pas", async ({ request }) => {
    for (const id of ["abc", "1", "..%2Fadmin", "0b9c3b62-8d5a-4f4e-9a55"]) {
      expect((await request.get(`/fr/profil/${id}`)).status(), id).toBe(404);
    }
  });

  test("/profil seul renvoie à la galerie, dans chaque langue", async ({ page }) => {
    await page.goto("/fr/profil");
    await expect(page).toHaveURL(/\/fr\/galerie$/);

    await page.goto("/en/profile");
    await expect(page).toHaveURL(/\/en\/gallery$/);
  });
});

test.describe("un profil, avec des données fixes", () => {
  test("montre le nom, le lieu, le nombre d'arbres, ses arbres, sans recherche ni filtres", async ({ page }) => {
    await page.goto("/fr/styleguide/profil");

    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Awa Diatta");
    const header = page.locator("main header");
    await expect(header.getByText("Kafountine, Sénégal")).toBeVisible();
    await expect(header.getByText("12 arbres approuvés")).toBeVisible();
    await expect(header.getByText("Inscrit depuis novembre 2026")).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: p.listTitle })).toBeVisible();
    await expect(cards(page)).toHaveCount(12);
    await expect(page.getByRole("search")).toHaveCount(0);
    await expect(page.getByRole("link", { name: p.back })).toHaveAttribute("href", "/fr/galerie");
    await expectSoundScreen(page);
  });
});

test.describe("avec la base", () => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");
  test.setTimeout(90_000);

  const token = () => `Essai${randomUUID().slice(0, 8)}`;
  const only = async (page: Page, word: string, count: number) => {
    // La page préparée apparaît d'abord, puis la sélection la remplace : on attend la sélection.
    await expect(cards(page).filter({ hasNotText: word })).toHaveCount(0);
    await expect(cards(page)).toHaveCount(count);
  };

  async function withAccount(baseURL: string | undefined, run: (account: Account) => Promise<void>) {
    const account = await temporaryAccount(baseURL!);
    try {
      await run(account);
    } finally {
      await discard(account);
    }
  }

  test("un arbre approuvé se trouve par sa ville ; un arbre en attente, non ; le planteur mène à son profil", async ({
    page,
    baseURL,
  }) => {
    const city = token();
    await withAccount(baseURL, async (account) => {
      await plantFor(account.id, { status: "approved", city, message: "Un manguier pour l’école", photo: "public" });
      await plantFor(account.id, { status: "pending", city: `${city} attente`, photo: "public" });
      await plantFor(account.id, { status: "rejected", city: `${city} refus`, photo: "public" });

      await page.goto(`/fr/galerie?q=${city}`);

      await only(page, city, 1);
      await expect(cards(page).first()).toContainText("Un manguier pour l’école");
      await expect(cards(page).first()).toContainText("Manguier");
      await cards(page).first().getByRole("link", { name: "Awa Diatta" }).click();

      await expect(page).toHaveURL(new RegExp(`/fr/profil/${account.id}$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Awa Diatta");
      await expect(page.getByText("1 arbre approuvé")).toBeVisible();
      await expect(cards(page)).toHaveCount(1);
      await expect(cards(page).first()).toContainText(city);
    });
  });

  test("cherche depuis le champ, dit quand rien ne correspond, et garde la recherche dans l'adresse", async ({
    page,
    baseURL,
  }) => {
    const city = token();
    await withAccount(baseURL, async (account) => {
      await plantFor(account.id, { status: "approved", city, photo: "public" });
      await page.goto("/fr/galerie");

      await search(page).fill(city.toLowerCase());
      await search(page).press("Enter");

      await expect(page).toHaveURL(/\?q=essai/);
      await only(page, city, 1);

      await search(page).fill(`zzqxjv${city}`);
      await search(page).press("Enter");

      await expect(page.getByRole("heading", { name: t.empty.filtered.title })).toBeVisible();
      await expect(cards(page)).toHaveCount(0);
    });
  });

  test("filtre par pays depuis les listes, compte les filtres et les efface", async ({ page, baseURL }) => {
    const word = token();
    await withAccount(baseURL, async (account) => {
      await plantFor(account.id, { status: "approved", city: `${word} Dakar`, country: "SN", photo: "public" });
      await plantFor(account.id, { status: "approved", city: `${word} Paris`, country: "FR", photo: "public" });
      await page.goto(`/fr/galerie?q=${word}`);
      await only(page, word, 2);

      await page.locator("summary", { hasText: t.filters.title }).click();
      await page.getByLabel(t.filters.country, { exact: true }).selectOption("FR");

      await expect(page).toHaveURL(/country=FR/);
      await only(page, "Paris", 1);
      await expect(page.getByText("2 filtres actifs")).toBeVisible();

      await page.getByRole("button", { name: t.filters.reset }).click();

      await expect(page).not.toHaveURL(/country=|q=/);
    });
  });

  test("« Voir plus » charge les arbres suivants, sans doublon, et rend le focus à la première carte ajoutée", async ({
    page,
    baseURL,
  }) => {
    const word = token();
    await withAccount(baseURL, async (account) => {
      const trees = Array.from({ length: 14 }, (_, index) => ({ city: `${word} ${index}` }));
      for (let from = 0; from < trees.length; from += 7) {
        await Promise.all(trees.slice(from, from + 7).map((tree) => plantFor(account.id, { status: "approved", photo: "public", ...tree })));
      }

      await page.goto(`/fr/galerie?q=${word}`);
      await only(page, word, 12);
      await more(page).click();

      await expect(cards(page)).toHaveCount(14);
      await expect(cards(page).nth(12)).toBeFocused();
      await expect(more(page)).toHaveCount(0);
      await expect(page.getByText("2 arbres de plus affichés")).toBeAttached();
      const places = (await cards(page).allInnerTexts()).map((text) => text.match(new RegExp(`${word} \\d+`))?.[0]);
      expect(new Set(places).size).toBe(14);
      expect(places).not.toContain(undefined);
    });
  });

  test.describe("poids des images de la première page", () => {
    // À densité 1 : la miniature de 480 px suffit à toutes les largeurs de la grille.
    test.use({ deviceScaleFactor: 1 });

    test("ne charge que des miniatures, dans le budget, et les autres photos au défilement", async ({
      page,
      baseURL,
      viewport,
    }) => {
      const word = token();
      await withAccount(baseURL, async (account) => {
        const trees = Array.from({ length: 14 }, (_, index) => ({ city: `${word} ${index}` }));
        for (let from = 0; from < trees.length; from += 7) {
          await Promise.all(trees.slice(from, from + 7).map((tree) => plantFor(account.id, { status: "approved", photo: "public", ...tree })));
        }
        const loaded = new Map<string, number>();
        page.on("response", async (response) => {
          if (!response.url().includes(`/plantation-public/${account.id}/`)) return;
          loaded.set(response.url(), (await response.body().catch(() => Buffer.alloc(0))).byteLength);
        });

        await page.goto(`/fr/galerie?q=${word}`);
        await only(page, word, 12);
        await page.waitForLoadState("networkidle");

        const urls = [...loaded.keys()];
        expect(urls.length).toBeGreaterThan(0);
        expect(urls.every((url) => /-480\.webp$/.test(url)), urls.join("\n")).toBe(true);
        const bytes = [...loaded.values()].reduce((sum, size) => sum + size, 0);
        expect(bytes).toBeLessThanOrEqual(galleryImageBudgetBytes);
        // Sur téléphone, une colonne : seules les premières photos sont demandées.
        if (viewport!.width < 768) expect(urls.length).toBeLessThan(12);

        // Les autres arrivent quand on descend.
        await cards(page).last().scrollIntoViewIfNeeded();
        await expect.poll(() => loaded.size, { timeout: 15_000 }).toBe(12);
        expect([...loaded.keys()].every((url) => /-480\.webp$/.test(url))).toBe(true);
      });
    });
  });

  test("un arbre refusé ou supprimé quitte la galerie dès que la base le sait", async ({ request, baseURL }) => {
    await withAccount(baseURL, async (account) => {
      const refused = await plantFor(account.id, { status: "approved", photo: "public" });
      const deleted = await plantFor(account.id, { status: "approved", photo: "public" });
      // Sans cache de navigateur : ce que le serveur répond, pas ce qu'un navigateur a gardé.
      const ids = async () =>
        ((await (await request.get(`/api/gallery?locale=fr&planter=${account.id}`)).json()).data.items as { id: string }[]).map(
          (card) => card.id,
        );
      expect((await ids()).sort()).toEqual([refused, deleted].sort());

      expect((await trustedClient().from("plantations").update({ status: "rejected" }).eq("id", refused)).error).toBeNull();
      expect(await ids()).toEqual([deleted]);

      expect((await trustedClient().from("plantations").delete().eq("id", deleted)).error).toBeNull();
      expect(await ids()).toEqual([]);
    });
  });

  test("un profil ne montre que ce que la personne accepte de montrer, sans les arbres non approuvés", async ({
    page,
    baseURL,
  }) => {
    const city = token();
    await withAccount(baseURL, async (account) => {
      await plantFor(account.id, { status: "approved", city, photo: "public", message: "Visible" });
      await plantFor(account.id, { status: "pending", city: `${city} attente`, photo: "public" });
      await plantFor(account.id, { status: "flagged", city: `${city} signalé`, photo: "public" });
      await trustedClient()
        .from("profiles")
        .update({ bio: "Je plante des manguiers.", city: "Diannah", country_code: "SN" })
        .eq("id", account.id);

      await page.goto(`/fr/profil/${account.id}`);

      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Awa Diatta");
      const header = page.locator("main header");
      await expect(header.getByText("Diannah, Sénégal")).toBeVisible();
      await expect(header.getByText("Je plante des manguiers.")).toBeVisible();
      await expect(header.getByText("1 arbre approuvé")).toBeVisible();
      await expect(cards(page)).toHaveCount(1);
      await expect(page).toHaveTitle(/Awa Diatta/);

      const html = await page.content();
      for (const secret of [account.email, "12.923456", "16.743219", "attente", "signalé"]) {
        expect(html, secret).not.toContain(secret);
      }

      const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!) as Record<string, unknown>;
      expect(data).toMatchObject({
        "@type": "Person",
        name: "Awa Diatta",
        url: `${new URL(page.url()).origin}/fr/profil/${account.id}`,
        description: "Je plante des manguiers.",
        address: { addressLocality: "Diannah", addressCountry: "Sénégal" },
      });
      expect(JSON.stringify(data)).not.toContain(account.email);
      await expectSoundScreen(page);
    });
  });

  test("le profil d'un compte suspendu est introuvable, comme celui d'un compte inconnu", async ({
    page,
    request,
    baseURL,
  }) => {
    await withAccount(baseURL, async (account) => {
      await plantFor(account.id, { status: "approved", photo: "public" });
      await trustedClient().from("profiles").update({ status: "suspended" }).eq("id", account.id);

      const suspended = await page.goto(`/fr/profil/${account.id}`);
      const unknown = await request.get(`/fr/profil/${randomUUID()}`);

      expect(suspended?.status()).toBe(404);
      expect(unknown.status()).toBe(404);
      // Son arbre quitte la galerie, lui aussi.
      const api = await request.get(`/api/gallery?locale=fr&planter=${account.id}`);
      expect((await api.json()).data.items).toEqual([]);
    });
  });

  test("la galerie remplie passe axe, sans débordement", async ({ page, baseURL }) => {
    const city = token();
    await withAccount(baseURL, async (account) => {
      await plantFor(account.id, { status: "approved", city, photo: "public", message: "Pour ma fille née ici" });

      await page.goto(`/fr/galerie?q=${city}`);
      await only(page, city, 1);
      await page.waitForLoadState("networkidle");

      await expectSoundScreen(page);
    });
  });

  test("l'API ne rend ni e-mail, ni position exacte, ni note de modération", async ({ request, baseURL }) => {
    await withAccount(baseURL, async (account) => {
      await plantFor(account.id, { status: "approved", photo: "public", note: "note interne" });

      const answer = await request.get(`/api/gallery?locale=fr&planter=${account.id}`);
      const raw = await answer.text();

      expect(answer.status()).toBe(200);
      for (const secret of [account.email, "note interne", "12.923456", "16.743219"]) expect(raw).not.toContain(secret);
      expect(answer.headers()["cache-control"]).toBe("public, max-age=0, s-maxage=60, stale-while-revalidate=120");
    });
  });
});
