// @vitest-environment node
// Le plan du site lu dans la base : ce qu'il compte, comment il découpe, et ce qu'il fait d'une panne.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { galleryLimits } from "@/constants/gallery";
import { SITEMAP_ARTICLES, SITEMAP_CATALOGUE_PER_FILE, SITEMAP_PROFILES_PER_FILE } from "@/constants/seo";
import { AppError } from "@/lib/security/errors";
import { NEWS_PAGE_SIZE } from "@/services/content/read";
import { catalogueSitemap, catalogueSitemapFiles, mainSitemap, profileSitemap, profileSitemapFiles, robots } from "@/services/seo/sitemap";

import { releasedUrls } from "../helpers/seo";

type Answer = { count?: number | null; data?: { id?: string | null; slug?: string }[] | null; error: unknown };

const answers = vi.hoisted(() => ({}) as Record<string, unknown>);
const range = vi.hoisted(() => vi.fn());
const getCountryRanking = vi.hoisted(() => vi.fn());

vi.mock("@/services/statistics/read", () => ({ getCountryRanking }));
vi.mock("@/lib/supabase/public", () => ({
  createPublicSupabase: () => ({
    from: (view: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        range: (from: number, to: number) => {
          range(from, to);
          return query;
        },
        abortSignal: async () => answers[view] as Answer,
      };
      return query;
    },
  }),
}));

const SITE = "https://www.plantelemonde.com";
const urls = async (entries: Promise<{ url: string }[]>) => (await entries).map(({ url }) => url);

beforeEach(() => {
  answers.public_plantations = { count: 0, error: null };
  answers.public_profiles = { count: 0, data: [], error: null };
  answers.public_shops = { count: 0, data: [], error: null };
  answers.public_products = { count: 0, data: [], error: null };
  answers.articles = { count: 0, data: [], error: null };
  getCountryRanking.mockResolvedValue({ rows: [], pages: 1 });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("plan des pages", () => {
  it("sans arbre, n'annonce ni page de galerie ni classement", async () => {
    const found = await urls(mainSitemap());

    expect(found).toContain(`${SITE}/fr`);
    expect(found.filter((url) => url.includes("/page/") || url.includes("/pays/") || url.includes("/countries/"))).toEqual([]);
  });

  it("annonce les pages de galerie que les arbres remplissent, et celles du classement", async () => {
    answers.public_plantations = { count: galleryLimits.pageSize * 2 + 1, error: null };
    getCountryRanking.mockResolvedValue({ rows: [{}], pages: 2 });

    const found = await urls(mainSitemap());

    expect(found).toContain(`${SITE}/fr/galerie/page/3`);
    expect(found).not.toContain(`${SITE}/fr/galerie/page/4`);
    expect(found).toContain(`${SITE}/fr/statistiques/pays/2`);
  });

  it("ne dépasse pas la dernière page que la galerie sert", async () => {
    answers.public_plantations = { count: galleryLimits.pageSize * (galleryLimits.maxPages + 10), error: null };

    const found = await urls(mainSitemap());

    expect(found).toContain(`${SITE}/fr/galerie/page/${galleryLimits.maxPages}`);
    expect(found).not.toContain(`${SITE}/fr/galerie/page/${galleryLimits.maxPages + 1}`);
  });
});

describe("plan des profils", () => {
  it.each([
    [0, 1],
    [null, 1],
    [SITEMAP_PROFILES_PER_FILE, 1],
    [SITEMAP_PROFILES_PER_FILE + 1, 2],
  ])("pour %s profils, compte %i fichier(s)", async (count, files) => {
    answers.public_profiles = { count, error: null };

    expect(await profileSitemapFiles()).toHaveLength(files);
  });

  it("lit la tranche du fichier demandé, et ignore une ligne sans identifiant", async () => {
    answers.public_profiles = { data: [{ id: "a" }, { id: null }], error: null };

    const found = await urls(profileSitemap(1));

    expect(range).toHaveBeenCalledExactlyOnceWith(SITEMAP_PROFILES_PER_FILE, 2 * SITEMAP_PROFILES_PER_FILE - 1);
    expect(found).toEqual([`${SITE}/fr/profil/a`, `${SITE}/en/profile/a`, ...Object.values(releasedUrls("/fr/profil/a"))]);
  });

  it("robots.txt cite chaque fichier", async () => {
    answers.public_profiles = { count: SITEMAP_PROFILES_PER_FILE + 1, error: null };

    expect((await robots()).sitemap).toEqual([
      `${SITE}/sitemap.xml`,
      `${SITE}/profils/sitemap/0.xml`,
      `${SITE}/profils/sitemap/1.xml`,
      `${SITE}/catalogue/sitemap/0.xml`,
    ]);
  });
});

describe("plan des actualités", () => {
  it("annonce chaque article publié et les pages plus anciennes", async () => {
    answers.articles = { count: NEWS_PAGE_SIZE * 2 + 1, data: [{ slug: "premiere-foret" }], error: null };

    const found = await urls(mainSitemap());

    expect(found).toContain(`${SITE}/fr/actualites/premiere-foret`);
    expect(found).toContain(`${SITE}/en/news/premiere-foret`);
    expect(found).toContain(`${SITE}/fr/actualites/page/3`);
    expect(found).not.toContain(`${SITE}/fr/actualites/page/4`);
    expect(range).toHaveBeenCalledWith(0, SITEMAP_ARTICLES - 1);
  });
});

describe("plan des boutiques et des produits", () => {
  it.each([
    [0, 0, 1],
    [SITEMAP_CATALOGUE_PER_FILE, 5, 1],
    [3, SITEMAP_CATALOGUE_PER_FILE + 1, 2],
  ])("pour %s boutiques et %s produits, compte %i fichier(s)", async (shops, products, files) => {
    answers.public_shops = { count: shops, error: null };
    answers.public_products = { count: products, error: null };

    expect(await catalogueSitemapFiles()).toHaveLength(files);
  });

  it("liste les boutiques ouvertes et les produits en vente de la tranche demandée", async () => {
    answers.public_shops = { data: [{ id: "b" }], error: null };
    answers.public_products = { data: [{ id: "p" }, { id: null }], error: null };

    const found = await urls(catalogueSitemap(1));

    expect(range).toHaveBeenCalledWith(SITEMAP_CATALOGUE_PER_FILE, 2 * SITEMAP_CATALOGUE_PER_FILE - 1);
    expect(found).toContain(`${SITE}/fr/boutique/b`);
    expect(found).toContain(`${SITE}/en/shop/b`);
    expect(found).toContain(`${SITE}/fr/marketplace/p`);
    expect(found).not.toContain(`${SITE}/fr/marketplace/null`);
  });
});

describe("base injoignable", () => {
  beforeEach(() => {
    answers.public_plantations = { error: new Error("panne") };
    answers.public_profiles = { error: new Error("panne") };
    answers.public_shops = { error: new Error("panne") };
    answers.public_products = { error: new Error("panne") };
    answers.articles = { error: new Error("panne") };
  });

  it("au build, publie quand même un plan sans ce qui dépend de la base", async () => {
    vi.stubEnv("NEXT_PHASE", "phase-production-build");

    expect(await urls(mainSitemap())).toContain(`${SITE}/fr`);
    expect(await profileSitemapFiles()).toEqual([{ id: 0 }]);
    expect(await profileSitemap(0)).toEqual([]);
    expect(await catalogueSitemapFiles()).toEqual([{ id: 0 }]);
    expect(await catalogueSitemap(0)).toEqual([]);
  });

  it("ensuite, l'erreur remonte : la dernière page réussie reste servie", async () => {
    await expect(mainSitemap()).rejects.toThrow(AppError);
    await expect(profileSitemapFiles()).rejects.toThrow(AppError);
    await expect(profileSitemap(0)).rejects.toThrow(AppError);
    await expect(catalogueSitemapFiles()).rejects.toThrow(AppError);
    await expect(catalogueSitemap(0)).rejects.toThrow(AppError);
  });
});
