// @vitest-environment node
// Les fonctions pures de la marketplace : prix, numéro WhatsApp, filtres de l'adresse, curseur,
// saisies et données structurées.
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { currencyCodes, productCurrencies, productLimits, productSorts } from "@/constants/products";
import { fetchProducts, reportWhatsappClick } from "@/lib/products/client";
import { decodeProductCursor, encodeProductCursor } from "@/lib/products/cursor";
import {
  activeFilters,
  cleanText,
  filterQuery,
  hasFilters,
  needsCurrency,
  noProductFilters,
  readFilters,
  writeFilters,
} from "@/lib/products/filters";
import { fitsCurrency, formatPrice, parsePrice } from "@/lib/products/price";
import { productData, serializeStructuredData } from "@/lib/products/structured-data";
import { whatsappUrl } from "@/lib/shops/contact";
import { toE164 } from "@/lib/shops/phone";
import {
  productCreateSchema,
  productFormSchema,
  productPublishFormSchema,
  productQuerySchema,
  productUpdateSchema,
} from "@/lib/validations/product";

const uuid = "9f1c6c9e-2b1a-4d55-8f4e-0a2b7c3d4e5f";
// Intl sépare les milliers et le symbole par des espaces insécables, qui varient d'une version à l'autre.
const spaced = (text: string) => text.replace(/\s/gu, " ");

afterEach(() => vi.unstubAllGlobals());

describe("prix", () => {
  it.each([
    ["2500", 2500],
    ["2 500", 2500],
    ["2\u00a0500", 2500],
    ["12,50", 12.5],
    ["12.5", 12.5],
  ])("lit « %s »", (text, amount) => {
    expect(parsePrice(text)).toBe(amount);
  });

  it.each(["", "0", "-5", "1e5", "12,345", "cent", "2500 F", "99999999999"])("refuse « %s »", (text) => {
    expect(parsePrice(text)).toBeNull();
  });

  it("n'admet pas de centimes dans une monnaie qui n'en a pas", () => {
    expect(fitsCurrency(2500.5, "XOF")).toBe(false);
    expect(fitsCurrency(2500, "XOF")).toBe(true);
    expect(fitsCurrency(12.5, "EUR")).toBe(true);
  });

  it("s'écrit selon la langue et la monnaie, sans centimes quand le montant est rond", () => {
    expect(spaced(formatPrice(2500, "XOF", "fr"))).toBe("2 500 F CFA");
    expect(spaced(formatPrice(12.5, "EUR", "fr"))).toBe("12,50 €");
    expect(spaced(formatPrice(12, "EUR", "fr"))).toBe("12 €");
    expect(spaced(formatPrice(1234.5, "USD", "en"))).toBe("$1,234.50");
    expect(spaced(formatPrice(2500, "XOF", "en"))).toBe("F CFA 2,500");
  });

  it("propose les mêmes monnaies que la base", () => {
    const folder = "supabase/migrations";
    const file = readdirSync(folder).find((name) => name.endsWith("_produits.sql"))!;
    const sql = readFileSync(`${folder}/${file}`, "utf8");
    const list = /currency text not null check \(currency in \(([^)]+)\)/s.exec(sql)?.[1] ?? "";

    expect([...list.matchAll(/'([A-Z]{3})'/g)].map((match) => match[1]).sort()).toEqual([...currencyCodes].sort());
    expect(Object.keys(productCurrencies)).toContain("XOF");
  });
});

describe("lien WhatsApp", () => {
  it("retire le signe du numéro et encode les caractères spéciaux du message", () => {
    const url = whatsappUrl("+221771234567", "Bonjour & merci ? « Compost » #1 = 100 %");

    expect(url).toBe(
      "https://wa.me/221771234567?text=Bonjour%20%26%20merci%20%3F%20%C2%AB%20Compost%20%C2%BB%20%231%20%3D%20100%20%25",
    );
    expect(new URL(url!).searchParams.get("text")).toBe("Bonjour & merci ? « Compost » #1 = 100 %");
  });

  it("part d'un numéro écrit avec des espaces, une fois vérifié et remis au format international", () => {
    expect(whatsappUrl(toE164("+221", "77 123 45 67")!, "Bonjour")).toBe("https://wa.me/221771234567?text=Bonjour");
  });

  it.each([
    "221771234567",
    "+221 77 123 45 67",
    "+221771234567?text=autre",
    "+221771234567/../autre",
    "javascript:alert(1)",
    "",
  ])("ne construit rien à partir de « %s »", (phone) => {
    expect(whatsappUrl(phone, "Bonjour")).toBeNull();
  });
});

describe("filtres de l'adresse", () => {
  const chosen = {
    q: "compost",
    category: 14,
    country: "SN",
    city: "Diannah",
    currency: "EUR" as const,
    min: 2,
    max: 40,
    sort: "price_asc" as const,
  };

  it("se relisent comme ils ont été écrits", () => {
    expect(readFilters(writeFilters("", chosen))).toEqual(chosen);
    expect(activeFilters(chosen)).toBe(6);
  });

  it("sans filtre, l'adresse reste nue ; les autres paramètres sont gardés", () => {
    expect(writeFilters("?utm=a&q=x&sort=old", noProductFilters)).toBe("?utm=a");
    expect(filterQuery(noProductFilters)).toBe("");
    expect(hasFilters(noProductFilters)).toBe(false);
  });

  it("ajoutent le franc CFA dès qu'un prix se compare", () => {
    expect(needsCurrency({ ...noProductFilters, min: 100 })).toBe(true);
    expect(needsCurrency({ ...noProductFilters, sort: "price_desc" })).toBe(true);
    expect(filterQuery({ ...noProductFilters, max: 500 })).toBe("currency=XOF&max=500");
    expect(filterQuery({ ...noProductFilters, sort: "old" })).toBe("sort=old");
  });

  it("ignorent une valeur illisible", () => {
    expect(readFilters("?category=99&country=Senegal&currency=ABC&min=-1&max=x&sort=cher")).toEqual(noProductFilters);
  });

  it("coupent un texte trop long sans casser un caractère", () => {
    expect(cleanText("  un   deux  ", 80)).toBe("un deux");
    expect(cleanText("🌱".repeat(100), 3)).toBe("🌱🌱🌱");
  });
});

describe("curseur", () => {
  const date = "2026-12-24 18:00:00.123456+00";

  it("revient tel qu'il est parti, pour chaque tri", () => {
    for (const sort of productSorts) {
      const value = sort.startsWith("price") ? "2500.00" : date;
      expect(decodeProductCursor(sort, encodeProductCursor(sort, value, uuid))).toEqual({ value, id: uuid });
    }
  });

  it("refuse le curseur d'un autre tri, ou fabriqué", () => {
    const forged = (content: unknown) => Buffer.from(JSON.stringify(content)).toString("base64url");

    expect(decodeProductCursor("price_asc", encodeProductCursor("new", date, uuid))).toBeNull();
    expect(decodeProductCursor("new", forged(["date", "2026'); drop table products; --", uuid]))).toBeNull();
    expect(decodeProductCursor("price_asc", forged(["price", "1 or 1=1", uuid]))).toBeNull();
    expect(decodeProductCursor("new", forged(["date", date, "autre"]))).toBeNull();
    expect(decodeProductCursor("new", "pas-un-curseur")).toBeNull();
  });
});

describe("saisie d'un produit", () => {
  const form = {
    name: "Compost mûr",
    description: "Un sac de 10 kg.",
    price: "2 500",
    currency: "XOF",
    categoryId: "14",
    countryCode: "SN",
    city: "Diannah",
    dialCode: "+221",
    phone: "77 123 45 67",
  };
  const problems = (schema: typeof productFormSchema, value: object) =>
    schema.safeParse(value).error?.issues.map((issue) => [issue.path.join("."), issue.message]) ?? [];

  it("convertit le prix et la catégorie en nombres, et nettoie les textes", () => {
    const parsed = productFormSchema.parse({ ...form, name: "  Compost\u0000 mûr  " });

    expect(parsed).toMatchObject({ name: "Compost mûr", price: 2500, categoryId: 14 });
  });

  it.each([
    [{ name: "A" }, "name", "tooShort"],
    [{ name: "x".repeat(productLimits.nameMax + 1) }, "name", "tooLong"],
    [{ description: "   " }, "description", "required"],
    [{ price: "" }, "price", "required"],
    [{ price: "gratuit" }, "price", "priceInvalid"],
    [{ price: "12,5" }, "price", "priceDecimals"],
    [{ categoryId: "17" }, "categoryId", "required"],
    [{ categoryId: "0" }, "categoryId", "required"],
    [{ city: "---" }, "city", "required"],
    [{ phone: "77-abc" }, "phone", "phoneInvalid"],
  ])("refuse %o", (change, path, message) => {
    expect(problems(productFormSchema, { ...form, ...change })).toContainEqual([path, message]);
  });

  it("demande l'engagement pour publier", () => {
    expect(productPublishFormSchema.safeParse({ ...form, acceptsRules: false }).error?.issues[0]).toMatchObject({
      path: ["acceptsRules"],
      message: "rulesRequired",
    });
    expect(productCreateSchema.safeParse({ ...form, shopId: uuid }).success).toBe(false);
    expect(productCreateSchema.safeParse({ ...form, shopId: uuid, acceptsRules: true }).success).toBe(true);
  });

  it("ne retire que des photos désignées par leur identifiant, deux au plus", () => {
    expect(productUpdateSchema.parse(form).removePhotos).toEqual([]);
    expect(productUpdateSchema.safeParse({ ...form, removePhotos: ["../secret"] }).success).toBe(false);
    expect(productUpdateSchema.safeParse({ ...form, removePhotos: [uuid, uuid, uuid] }).success).toBe(false);
  });

  it("lit les paramètres de la liste et refuse tout ce qui n'est pas prévu", () => {
    expect(productQuerySchema.parse({ category: "3", min: "100", sort: "price_asc", q: "  miel " })).toEqual({
      category: 3,
      min: 100,
      sort: "price_asc",
      q: "miel",
    });
    for (const query of [
      { category: "17" },
      { country: "senegal" },
      { currency: "ABC" },
      { min: "-2" },
      { sort: "nom" },
      { cursor: "a b" },
      { shop: uuid },
      { status: "suspended" },
    ]) {
      expect(productQuerySchema.safeParse(query).success).toBe(false);
    }
  });
});

describe("données structurées", () => {
  const product = {
    id: uuid,
    name: "Compost </script><script>alert(1)</script>",
    description: "Sac de 10 kg",
    price: 2500,
    currency: "XOF",
    categoryId: 14,
    countryCode: "SN",
    city: "Diannah",
    shopId: uuid,
    shopName: "Pépinière",
    whatsapp: "+221771234567",
    createdAt: "2026-12-24",
    photos: [],
  };

  it("décrivent le produit et son offre, sans le numéro du vendeur", () => {
    const data = productData(product, { url: "https://site.test/p", category: "Engrais biologiques" });

    expect(data).toMatchObject({
      "@type": "Product",
      category: "Engrais biologiques",
      offers: { "@type": "Offer", price: "2500", priceCurrency: "XOF", seller: { name: "Pépinière" } },
    });
    expect(data).not.toHaveProperty("image");
    expect(JSON.stringify(data)).not.toContain("771234567");
  });

  it("portent les photos et ne laissent rien sortir de la balise", () => {
    const photo = { thumbnail: { src: "https://f.test/a-480.webp" }, medium: { src: "https://f.test/a-960.webp" } };
    const data = productData({ ...product, photos: [photo as never] }, { url: "https://site.test/p", category: "" });

    expect(data).toMatchObject({ image: ["https://f.test/a-960.webp"] });
    expect(data).not.toHaveProperty("category");
    expect(serializeStructuredData(data)).not.toContain("</script>");
  });
});

describe("appels du navigateur", () => {
  it("demande la page filtrée, avec le curseur quand il y en a un", async () => {
    const fetcher = vi.fn(async () => Response.json({ data: { items: [], nextCursor: null } }));
    vi.stubGlobal("fetch", fetcher);
    const signal = new AbortController().signal;

    await expect(fetchProducts("category=3", "abc", signal)).resolves.toEqual({ items: [], nextCursor: null });
    await fetchProducts("", null, signal);

    expect(fetcher.mock.calls.map((call) => (call as unknown[])[0])).toEqual(["/api/products?category=3&cursor=abc", "/api/products?"]);
  });

  it("rejette quand le serveur refuse", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 429 })));

    await expect(fetchProducts("", null, new AbortController().signal)).rejects.toThrow("429");
  });

  it("compte un clic vers WhatsApp sans rien dire de la personne", () => {
    const sendBeacon = vi.fn();
    vi.stubGlobal("navigator", { sendBeacon });

    reportWhatsappClick(uuid);

    expect(sendBeacon).toHaveBeenCalledWith(`/api/products/${uuid}/whatsapp-click`);
    vi.stubGlobal("navigator", {});
    expect(() => reportWhatsappClick(uuid)).not.toThrow();
  });
});
