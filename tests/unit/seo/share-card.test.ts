// @vitest-environment node
// L'image de partage des pages sans photo : ce qu'elle dessine, et ce qu'elle refuse de dessiner.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { drawableCard, shareCardImage } from "@/lib/seo/share-card";
import { shareCardParamsSchema, shareCardQuerySchema } from "@/lib/validations/share-card";
import { shareCard } from "@/services/seo/share-card";

const getArticle = vi.hoisted(() => vi.fn());
const getPublicShop = vi.hoisted(() => vi.fn());

vi.mock("@/services/content/read", () => ({ getArticle }));
vi.mock("@/services/shops/read", () => ({ getPublicShop }));
vi.mock("next-intl/server", () => ({
  getTranslations: async ({ namespace }: { namespace: string }) => (key: string) => `${namespace}.${key}`,
}));

const SHOP = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a11";
const SITE = "https://www.plantelemonde.com";
const card = { site: "PlanteleMonde", kicker: "Actualités", title: "La première forêt", footer: "www.plantelemonde.com" };

const pngSize = async (response: Response) => {
  const bytes = Buffer.from(await response.arrayBuffer());
  expect(bytes.subarray(1, 4).toString()).toBe("PNG");
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), bytes: bytes.length };
};

beforeEach(() => {
  getArticle.mockResolvedValue({ slug: "premiere-foret", title: "La première forêt 🌳" });
  getPublicShop.mockResolvedValue({ id: SHOP, name: "La Pépinière", city: "Ziguinchor", countryCode: "SN" });
});
afterEach(() => vi.clearAllMocks());

describe("textes dessinés", () => {
  it("retire les emoji, qui seraient téléchargés d'un autre serveur, et raccourcit les titres", () => {
    const drawn = drawableCard({ ...card, title: `Une forêt 🌳 ${"très ".repeat(40)}grande` });

    expect(drawn?.title).not.toContain("🌳");
    expect(Array.from(drawn!.title).length).toBeLessThanOrEqual(90);
  });

  it.each(["متجر الأشجار", "森林", "Лес"])("ne dessine pas « %s » : la police n'a pas ces lettres", (title) => {
    expect(drawableCard({ ...card, title })).toBeNull();
  });

  it("garde les accents et la ponctuation du français, de l'espagnol et du portugais", () => {
    expect(drawableCard({ ...card, title: "L’été « ¿Qué tal? » à São Tomé — 5 €" })?.title).toContain("São Tomé");
  });
});

describe("image", () => {
  it("est un PNG léger à la taille des réseaux, gardé un jour", async () => {
    const response = await shareCardImage({ ...card, detail: "Ziguinchor, Sénégal" });

    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toContain("max-age=86400");
    const { width, height, bytes } = await pngSize(response);
    expect({ width, height }).toEqual({ width: 1200, height: 630 });
    expect(bytes).toBeLessThan(120 * 1024);
  }, 30_000);
});

describe("service", () => {
  it("dessine un article publié", async () => {
    const response = await shareCard("article", "premiere-foret", "fr");

    expect(response.headers.get("content-type")).toBe("image/png");
    expect(getArticle).toHaveBeenCalledWith("fr", "premiere-foret");
  }, 30_000);

  it("dessine une boutique ouverte, avec sa ville", async () => {
    const response = await shareCard("shop", SHOP, "en");

    expect(response.headers.get("content-type")).toBe("image/png");
    expect(getPublicShop).toHaveBeenCalledWith(SHOP);
  }, 30_000);

  it("renvoie à l'image du site un titre que la police ne sait pas écrire", async () => {
    getArticle.mockResolvedValue({ slug: "a", title: "أول غابة" });

    const response = await shareCard("article", "a", "fr");

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`${SITE}/images/partage-fr.jpg`);
  });

  it.each([
    ["article", "brouillon"],
    ["shop", SHOP],
    ["shop", "pas-un-identifiant"],
  ] as const)("ne montre rien de ce que la page publique ne montre pas (%s %s)", async (kind, key) => {
    getArticle.mockResolvedValue(null);
    getPublicShop.mockResolvedValue(null);

    await expect(shareCard(kind, key, "fr")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("adresse de l'image", () => {
  it("n'accepte que les pages sans photo et une clé simple", () => {
    expect(shareCardParamsSchema.safeParse({ kind: "article", key: "premiere-foret" }).success).toBe(true);
    for (const params of [{ kind: "profile", key: "a" }, { kind: "article", key: "../secret" }, { kind: "shop", key: "x".repeat(81) }]) {
      expect(shareCardParamsSchema.safeParse(params).success).toBe(false);
    }
  });

  it("prend le français sans langue, et ignore ce que les réseaux ajoutent", () => {
    expect(shareCardQuerySchema.parse({ fbclid: "x" })).toEqual({ lang: "fr" });
    expect(shareCardQuerySchema.safeParse({ lang: "xx" }).success).toBe(false);
  });
});
