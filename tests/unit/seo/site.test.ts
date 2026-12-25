// @vitest-environment node
import { existsSync } from "node:fs";

import { createTranslator } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import { noIndexPaths, shareImagePath, staticPages, type StaticPagePath } from "@/constants/seo";
import critical from "@/i18n/critical-messages.json";
import en from "@/i18n/messages/en.json";
import fr from "@/i18n/messages/fr.json";
import { locales } from "@/i18n/locales";
import { headerRules } from "@/lib/security/headers";
import { mainSitemapPages, localizedEntries, profilePages, robotsRules } from "@/lib/seo/sitemap";
import { articleData } from "@/lib/seo/structured-data";
import { breadcrumbData, organizationData, serializeStructuredData, websiteData } from "@/lib/seo/structured-data";
import { assetUrl, languageUrls, pageUrl, siteOrigin } from "@/lib/seo/urls";

import { releasedUrls } from "../helpers/seo";

const SITE = "https://www.plantelemonde.com";
const paths = Object.keys(staticPages) as StaticPagePath[];

afterEach(() => vi.unstubAllEnvs());

describe("adresses", () => {
  it("écrit l'adresse complète de chaque langue", () => {
    expect(pageUrl("fr", "/")).toBe(`${SITE}/fr`);
    expect(pageUrl("en", "/a-propos")).toBe(`${SITE}/en/about`);
    expect(assetUrl("/icons/icon-512.png")).toBe(`${SITE}/icons/icon-512.png`);
  });

  it("déclare les deux langues et, pour les autres, le français", () => {
    expect(languageUrls("/galerie")).toEqual({
      fr: `${SITE}/fr/galerie`,
      en: `${SITE}/en/gallery`,
      ...releasedUrls("/fr/galerie"),
      "x-default": `${SITE}/fr/galerie`,
    });
  });

  it("sans réglage, prend le domaine officiel", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    expect(siteOrigin()).toBe(SITE);
  });

  it("ne double pas la barre quand l'adresse du site en a une", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", `${SITE}/`);
    expect(siteOrigin()).toBe(SITE);
  });
});

// Deux pages au même titre ou à la même description se concurrencent dans les moteurs de recherche.
describe.each([
  ["fr", fr],
  ["en", en],
] as const)("textes des pages, en %s", (locale, messages) => {
  const t = createTranslator({ locale, messages }) as unknown as (key: string) => string;

  it("chaque page a un titre et une description qui existent dans les traductions", () => {
    for (const path of paths) {
      for (const key of [staticPages[path].title, staticPages[path].description]) {
        expect(t(key), `${path} : ${key}`).not.toBe(key);
      }
    }
  });

  it("aucun titre ni aucune description ne sert deux fois", () => {
    for (const field of ["title", "description"] as const) {
      const texts = paths.map((path) => t(staticPages[path][field]));
      expect(new Set(texts).size).toBe(texts.length);
    }
  });

  it("la page de secours reprend les textes de l'écran d'erreur", () => {
    const { title, description, retry } = messages.errors;
    expect(critical[locale]).toEqual({ title, description, retry });
  });

  it("a son image de partage", () => {
    expect(existsSync(`public${shareImagePath(locale)}`)).toBe(true);
  });
});

describe("plan du site", () => {
  const pages = mainSitemapPages({ galleryPages: 3, rankingPages: 2 });
  const urls = localizedEntries(pages).map((entry) => entry.url);

  it("liste chaque page publique dans les deux langues, sans doublon", () => {
    expect(urls).toEqual(expect.arrayContaining([`${SITE}/fr`, `${SITE}/en/about`, `${SITE}/fr/galerie/page/3`, `${SITE}/en/statistics/countries/2`]));
    expect(new Set(urls).size).toBe(urls.length);
    // La première page de la galerie est la galerie elle-même.
    expect(urls).not.toContain(`${SITE}/fr/galerie/page/1`);
  });

  it("ne propose aucune page privée ni aucune page à ne pas garder", () => {
    for (const url of urls) {
      expect(url).not.toMatch(/admin|dashboard|planter$|\/plant$|verification|reinitialiser|reset-password|hors-ligne|offline|styleguide/);
    }
  });

  it("donne avec chaque adresse les versions dans les autres langues", () => {
    const [entry] = localizedEntries(profilePages(["0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a11"]));
    expect(entry).toEqual({
      url: `${SITE}/fr/profil/0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a11`,
      alternates: {
        languages: {
          fr: `${SITE}/fr/profil/0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a11`,
          en: `${SITE}/en/profile/0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a11`,
          ...releasedUrls("/fr/profil/0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a11"),
          "x-default": `${SITE}/fr/profil/0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a11`,
        },
      },
    });
  });

  it("robots.txt ouvre le public, ferme l'API et les espaces privés, et cite chaque fichier du plan", () => {
    expect(robotsRules([{ id: 0 }, { id: 1 }])).toEqual({
      rules: {
        userAgent: "*",
        // Les images de partage dessinées à la demande restent lisibles par les réseaux.
        allow: ["/", "/api/og/"],
        disallow: ["/api/", ...["/dashboard", "/admin"].flatMap((area) => [area, ...locales.map((locale) => `/${locale}${area}`)])],
      },
      sitemap: [`${SITE}/sitemap.xml`, `${SITE}/profils/sitemap/0.xml`, `${SITE}/profils/sitemap/1.xml`],
    });
  });
});

describe("pages à ne pas garder", () => {
  const sources = headerRules()
    .filter((rule) => rule.headers.some(({ key }) => key === "X-Robots-Tag"))
    .map((rule) => rule.source);

  it("reçoivent l'en-tête X-Robots-Tag sous leur adresse de chaque langue", () => {
    expect(sources).toEqual(
      expect.arrayContaining([
        "/fr/verification/:path*",
        "/en/verification/:path*",
        "/fr/reinitialiser-mot-de-passe/:path*",
        "/en/reset-password/:path*",
        "/fr/planter/:path*",
        "/en/plant/:path*",
        "/en/offline/:path*",
        "/en/admin/:path*",
      ]),
    );
    expect(sources.filter((source) => /^\/(fr|en)\//.test(source))).toHaveLength(noIndexPaths.length * 2);
  });

  it("chaque page sans indexation dans ses métadonnées a aussi l'en-tête", () => {
    const hidden = paths.filter((path) => "index" in staticPages[path]);
    for (const path of hidden) expect(noIndexPaths).toContain(path);
  });
});

describe("données structurées", () => {
  it("décrit l'organisation avec ses coordonnées", () => {
    expect(organizationData()).toMatchObject({
      "@type": "Organization",
      "@id": `${SITE}/#organization`,
      name: "PlanteleMonde",
      url: SITE,
      logo: `${SITE}/icons/icon-512.png`,
      email: "plantelemonde@gmail.com",
      telephone: "+221 77 133 14 82",
      address: { addressLocality: "Diannah, Kafountine", addressRegion: "Ziguinchor", addressCountry: "SN" },
    });
    expect(organizationData()).not.toHaveProperty("sameAs");
  });

  it("décrit le site, rattaché à l'organisation", () => {
    expect(websiteData("en")).toMatchObject({ "@type": "WebSite", url: `${SITE}/en`, inLanguage: "en", publisher: { "@id": `${SITE}/#organization` } });
  });

  it("numérote le chemin depuis l'accueil", () => {
    expect(breadcrumbData([{ name: "Accueil", url: `${SITE}/fr` }, { name: "Galerie", url: `${SITE}/fr/galerie` }]).itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Accueil", item: `${SITE}/fr` },
      { "@type": "ListItem", position: 2, name: "Galerie", item: `${SITE}/fr/galerie` },
    ]);
  });

  it("décrit une actualité, publiée par l'organisation", () => {
    const data = articleData({
      url: `${SITE}/fr/actualites/premiere-foret`,
      headline: "Une forêt ".repeat(30),
      description: "Cent baobabs.",
      publishedAt: "2026-12-25T10:00:00+00:00",
      image: `${SITE}/api/og/article/premiere-foret?lang=fr`,
      locale: "fr",
    });

    expect(data).toMatchObject({
      "@type": "Article",
      datePublished: "2026-12-25T10:00:00+00:00",
      inLanguage: "fr",
      mainEntityOfPage: `${SITE}/fr/actualites/premiere-foret`,
      publisher: { "@id": `${SITE}/#organization`, name: "PlanteleMonde" },
    });
    expect(Array.from(data.headline).length).toBeLessThanOrEqual(110);
  });

  it("ne peut pas fermer la balise qui le porte", () => {
    expect(serializeStructuredData({ name: "</script>" })).not.toContain("</script>");
  });
});
