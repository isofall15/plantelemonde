// Ce que les moteurs de recherche et les liens partagés voient, sur le build de production.

import { expect, test, type Page } from "@playwright/test";

import { useSession } from "./helpers/session";

// Rien ici ne dépend de la taille de l'écran : vérifié une fois.
test.beforeEach(({}, testInfo) => test.skip(testInfo.project.name !== "desktop", "Indépendant de la taille de l'écran."));

/** Les pages proposées aux moteurs de recherche, avec leurs deux adresses. */
const indexed: readonly (readonly [string, string])[] = [
  ["/fr", "/en"],
  ["/fr/a-propos", "/en/about"],
  ["/fr/partenaires", "/en/partners"],
  ["/fr/contact", "/en/contact"],
  ["/fr/carte", "/en/map"],
  ["/fr/galerie", "/en/gallery"],
  ["/fr/statistiques", "/en/statistics"],
  ["/fr/statistiques/pays/1", "/en/statistics/countries/1"],
  ["/fr/sponsoring", "/en/sponsor"],
  ["/fr/inscription", "/en/signup"],
  ["/fr/connexion", "/en/login"],
  ["/fr/mot-de-passe-oublie", "/en/forgot-password"],
  ["/fr/mentions-legales", "/en/legal-notice"],
  ["/fr/politique-de-confidentialite", "/en/privacy-policy"],
];

const hidden = ["/fr/verification", "/en/verification", "/fr/reinitialiser-mot-de-passe", "/en/reset-password", "/fr/hors-ligne", "/en/offline"];

function head(page: Page) {
  return page.evaluate(() => {
    const content = (selector: string) => document.querySelector(selector)?.getAttribute("content") ?? null;
    return {
      title: document.title,
      description: content('meta[name="description"]'),
      robots: content('meta[name="robots"]'),
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? null,
      languages: Object.fromEntries(
        [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map((link) => [link.getAttribute("hreflang"), link.getAttribute("href")]),
      ),
      ogTitle: content('meta[property="og:title"]'),
      ogImage: content('meta[property="og:image"]'),
      ogLocale: content('meta[property="og:locale"]'),
      twitterCard: content('meta[name="twitter:card"]'),
      jsonLd: [...document.querySelectorAll('script[type="application/ld+json"]')].map((script) => JSON.parse(script.textContent ?? "null")),
    };
  });
}

test.describe("métadonnées des pages publiques", () => {
  for (const locale of ["fr", "en"] as const) {
    test(`chaque page a son titre, sa description, son adresse de référence et ses versions, en ${locale}`, async ({ page, request, baseURL }) => {
      test.slow();
      const titles: string[] = [];
      const descriptions: string[] = [];
      const images = new Set<string>();

      for (const pair of indexed) {
        const path = pair[locale === "fr" ? 0 : 1];
        const response = await page.goto(path);
        expect(response?.status(), path).toBe(200);
        expect(response?.headers()["x-robots-tag"], path).toBeUndefined();

        const found = await head(page);
        expect(found.title, path).toContain("PlanteleMonde");
        expect(found.description, path).toBeTruthy();
        expect(found.robots, path).toBeNull();
        expect(found.canonical, path).toBe(`${baseURL}${path}`);
        expect(found.languages, path).toEqual({ fr: `${baseURL}${pair[0]}`, en: `${baseURL}${pair[1]}`, "x-default": `${baseURL}${pair[0]}` });
        expect(found.ogTitle, path).toBeTruthy();
        expect(found.ogLocale, path).toBe(locale === "fr" ? "fr_FR" : "en_US");
        expect(found.twitterCard, path).toBe("summary_large_image");
        titles.push(found.title);
        descriptions.push(found.description!);
        images.add(found.ogImage!);
      }

      expect(new Set(titles).size, titles.join("\n")).toBe(titles.length);
      expect(new Set(descriptions).size, descriptions.join("\n")).toBe(descriptions.length);

      expect([...images]).toEqual([`${baseURL}/images/partage-${locale}.jpg`]);
      const image = await request.get([...images][0]!);
      expect(image.status()).toBe(200);
      expect(image.headers()["content-type"]).toBe("image/jpeg");
    });
  }
});

test.describe("pages à ne pas garder", () => {
  for (const path of hidden) {
    test(`${path} le dit dans ses métadonnées et dans l'en-tête`, async ({ page }) => {
      const response = await page.goto(path);

      expect(response?.headers()["x-robots-tag"]).toContain("noindex");
      expect((await head(page)).robots).toContain("noindex");
    });
  }

  for (const path of ["/fr/planter", "/en/plant", "/fr/dashboard", "/en/dashboard/trees", "/fr/admin", "/en/admin/users"]) {
    test(`${path} ne se laisse pas garder, même sans compte`, async ({ request }) => {
      const response = await request.get(path, { maxRedirects: 0 });

      expect(response.status()).toBeGreaterThanOrEqual(300);
      expect(response.headers()["x-robots-tag"]).toContain("noindex");
    });
  }

  test.describe("avec un compte", () => {
    useSession("user");

    for (const path of ["/fr/dashboard", "/fr/planter"]) {
      test(`${path} est marquée dans ses métadonnées et dans l'en-tête`, async ({ page }) => {
        const response = await page.goto(path);

        expect(response?.status()).toBe(200);
        expect(response?.headers()["x-robots-tag"]).toContain("noindex");
        expect((await head(page)).robots).toContain("noindex");
      });
    }
  });
});

const locations = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]!);

test.describe("plan du site et robots.txt", () => {
  test("robots.txt ouvre le public, ferme le reste et cite les fichiers du plan, qui répondent", async ({ request, baseURL }) => {
    const response = await request.get("/robots.txt");
    const text = await response.text();

    expect(response.status()).toBe(200);
    expect(text).toContain("Allow: /");
    for (const area of ["/api/", "/dashboard", "/admin", "/fr/dashboard", "/en/admin"]) expect(text).toContain(`Disallow: ${area}`);

    const sitemaps = [...text.matchAll(/^Sitemap: (.+)$/gm)].map((match) => match[1]!.trim());
    expect(sitemaps).toContain(`${baseURL}/sitemap.xml`);
    expect(sitemaps).toContain(`${baseURL}/profils/sitemap/0.xml`);
    expect(sitemaps).toContain(`${baseURL}/catalogue/sitemap/0.xml`);
    expect(text).toContain("Allow: /api/og/");
    for (const url of sitemaps) {
      const file = await request.get(url);
      expect(file.status(), url).toBe(200);
      expect(file.headers()["content-type"], url).toContain("xml");
      expect(await file.text(), url).toContain("<urlset");
    }
  });

  test("sitemap.xml liste les pages publiques des deux langues, et toutes répondent", async ({ request, baseURL }) => {
    test.slow();
    const xml = await (await request.get("/sitemap.xml")).text();
    const urls = locations(xml);

    for (const path of ["/fr", "/en/about", "/fr/galerie", "/en/statistics", "/fr/politique-de-confidentialite"]) {
      expect(urls).toContain(`${baseURL}${path}`);
    }
    expect(urls.join(" ")).not.toMatch(/admin|dashboard|\/planter(\s|$)|verification|hors-ligne|styleguide|\/api\//);
    expect(xml).toContain('hreflang="x-default"');

    for (const url of urls) expect((await request.get(url, { maxRedirects: 0 })).status(), url).toBe(200);
  });
});

test.describe("liste des boutiques", () => {
  for (const [from, to] of [["/fr/boutique", "/fr/marketplace"], ["/en/shop", "/en/marketplace"]] as const) {
    test(`${from} renvoie pour de bon vers ${to}`, async ({ request, baseURL }) => {
      const response = await request.get(from, { maxRedirects: 0 });

      expect(response.status()).toBe(308);
      expect(new URL(response.headers().location ?? "", baseURL).pathname).toBe(to);
    });
  }
});

test.describe("données structurées", () => {
  test("l'accueil décrit l'organisation et le site", async ({ page, baseURL }) => {
    await page.goto("/fr");
    const { jsonLd } = await head(page);

    expect(jsonLd.map((data) => data["@type"])).toEqual(["Organization", "WebSite"]);
    expect(jsonLd[1].url).toBe(`${baseURL}/fr`);
  });

  test("une page intérieure dit comment on y arrive", async ({ page, baseURL }) => {
    await page.goto("/en/gallery");
    const { jsonLd } = await head(page);

    expect(jsonLd).toHaveLength(1);
    expect(jsonLd[0]["@type"]).toBe("BreadcrumbList");
    expect(jsonLd[0].itemListElement.map((item: { item: string }) => item.item)).toEqual([`${baseURL}/en`, `${baseURL}/en/gallery`]);
  });
});

test.describe("page introuvable", () => {
  for (const [path, title] of [
    ["/fr/cette-page-n-existe-pas", "Page introuvable"],
    ["/en/this-page-does-not-exist", "Page not found"],
    ["/fr/profil/inconnu", "Page introuvable"],
    // Une adresse avec un point ne passe pas par le proxy.
    ["/nimporte.php", "Page introuvable"],
    ["/de/page.html", "Page introuvable"],
  ] as const) {
    test(`${path} répond 404 dans sa langue, sans détail technique`, async ({ page }) => {
      const response = await page.goto(path);

      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
      await expect(page.locator("main")).not.toContainText(/error|exception|stack|at \//i);
      expect((await head(page)).robots).toContain("noindex");
    });
  }
});
