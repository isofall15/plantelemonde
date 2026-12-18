// @vitest-environment node
// La logique de la galerie, sans base ni écran : texte coupé, images, curseur, filtres de l'adresse,
// paramètres de la route et données structurées d'un profil.
import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import { cardImageSizes, galleryLimits } from "@/constants/gallery";
import { plantationLimits } from "@/constants/limits";
import { galleryRowSchema, toCard, fullName, type GalleryRow } from "@/lib/gallery/cards";
import { decodeCursor, encodeCursor } from "@/lib/gallery/cursor";
import {
  activeFilters,
  cleanSearch,
  filterQuery,
  hasFilters,
  isSearchable,
  noFilters,
  readFilters,
  writeFilters,
} from "@/lib/gallery/filters";
import { cardPhoto, photoVariants } from "@/lib/gallery/images";
import { personData, serializeStructuredData } from "@/lib/gallery/structured-data";
import { truncateText } from "@/lib/gallery/text";
import type { PublicProfile } from "@/lib/gallery/types";
import { galleryPageSchema, galleryQuerySchema, profileParamsSchema } from "@/lib/validations/gallery";
import { GALLERY_REVALIDATE_SECONDS } from "@/services/gallery/read";

vi.mock("next/cache", () => ({ unstable_cache: <T>(load: T) => load }));

const id = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a11";
const other = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a12";

describe("le texte d'une carte", () => {
  it("garde tel quel un texte qui tient", () => {
    expect(truncateText("Pour ma fille", 160)).toBe("Pour ma fille");
    expect(truncateText("  Pour ma fille \n", 160)).toBe("Pour ma fille");
    expect(truncateText("abcd", 4)).toBe("abcd");
  });

  it("coupe à la fin d'un mot et ajoute « … »", () => {
    expect(truncateText("abc def ghi", 8)).toBe("abc def…");
    expect(truncateText("Bonjour, le monde entier", 10)).toBe("Bonjour…");
  });

  it("ne dépasse jamais la longueur demandée, « … » compris", () => {
    const text = "Je plante cet arbre pour ma fille née ici, au bord du fleuve, afin qu’elle grandisse à son ombre.";
    for (const max of [5, 12, 20, 33, 60, 90]) {
      const cut = truncateText(text, max);
      expect(Array.from(cut).length).toBeLessThanOrEqual(max);
      expect(cut.endsWith("…")).toBe(true);
      // Le début est celui du texte, et la coupe tombe à la fin d'un mot.
      const start = cut.slice(0, -1);
      expect(text.startsWith(start)).toBe(true);
    }
  });

  it("réduit un mot très long sans le laisser à presque rien", () => {
    expect(truncateText("abcdefghijklmnop", 8)).toBe("abcdefg…");
  });

  it("ne coupe jamais un emoji en deux", () => {
    expect(truncateText("🌳".repeat(10), 5)).toBe("🌳🌳🌳🌳…");
  });
});

describe("les images d'une carte", () => {
  const link = (path: string) => `https://fichiers.test/${path}`;
  const row = { thumbnailPath: "a-480.webp", mediumPath: "a-960.webp", color: "#2e9e65" };

  it("garde la miniature et la variante moyenne, aux largeurs des fichiers", () => {
    const photo = cardPhoto({ ...row, width: 960, height: 720 }, link);

    expect(photo.thumbnail).toEqual({ src: link("a-480.webp"), width: plantationLimits.thumbnailWidth });
    expect(photo.medium).toEqual({ src: link("a-960.webp"), width: plantationLimits.mediumWidth });
    expect([photo.width, photo.height]).toEqual([480, 360]);
    expect(photo.color).toBe("#2e9e65");
  });

  it("n'agrandit pas une photo plus étroite que la variante", () => {
    const photo = cardPhoto({ ...row, width: 300, height: 200 }, link);

    expect(photo.thumbnail.width).toBe(300);
    expect(photo.medium.width).toBe(300);
    expect([photo.width, photo.height]).toEqual([300, 200]);
  });

  it("compose un srcset sans candidat en double", () => {
    expect(photoVariants(cardPhoto({ ...row, width: 960, height: 720 }, link)).map((v) => v.width)).toEqual([480, 960]);
    expect(photoVariants(cardPhoto({ ...row, width: 300, height: 200 }, link))).toHaveLength(1);
  });

  it("choisit la largeur de l'image d'après les colonnes de la grille", () => {
    // Les mêmes seuils que la grille : md = 768 px, lg = 1024 px, xl = 1280 px.
    expect(cardImageSizes).toBe(
      "(min-width: 1280px) 25vw, (min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw",
    );
    const grid = readFileSync("src/components/gallery/gallery-grid.tsx", "utf8");
    expect(grid).toContain("grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4");
  });
});

describe("le curseur", () => {
  it("revient intact après avoir été écrit", () => {
    const text = encodeCursor(["2026-12-10", id]);

    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeCursor(text)).toEqual(["2026-12-10", id]);
  });

  it.each([
    ["du texte quelconque", "pas-un-curseur"],
    ["vide", ""],
    ["du JSON qui n'est pas un tableau", Buffer.from('{"a":1}').toString("base64url")],
    ["un tableau trop court", Buffer.from(`["2026-12-10"]`).toString("base64url")],
    ["un tableau trop long", Buffer.from(`["2026-12-10","${id}",1]`).toString("base64url")],
    ["une date impossible", Buffer.from(`["2026-13-40","${id}"]`).toString("base64url")],
    ["un identifiant qui n'en est pas un", Buffer.from(`["2026-12-10","1; drop table"]`).toString("base64url")],
  ])("est refusé quand il est %s", (_label, value) => {
    expect(decodeCursor(value)).toBeNull();
  });
});

describe("les filtres de l'adresse", () => {
  it("sont lus dans l'adresse", () => {
    expect(readFilters("?country=SN&continent=AF&tree=4&q=baobab&sort=old")).toEqual({
      country: "SN",
      continent: "AF",
      tree: 4,
      q: "baobab",
      sort: "old",
    });
    expect(readFilters("")).toEqual(noFilters);
  });

  it.each([
    ["un pays en minuscules", "?country=sn"],
    ["un pays trop long", "?country=SEN"],
    ["un continent inconnu", "?continent=XX"],
    ["une espèce qui n'est pas un nombre", "?tree=baobab"],
    ["une espèce à zéro", "?tree=0"],
    ["une espèce hors de la plage", "?tree=99999"],
    ["une recherche d'une seule lettre", "?q=a"],
    ["un tri inconnu", "?sort=hasard"],
  ])("ignorent %s", (_label, search) => {
    expect(readFilters(search)).toEqual(noFilters);
  });

  it("nettoient la recherche : espaces en trop, longueur permise", () => {
    expect(cleanSearch("  baobab   rouge \n")).toBe("baobab rouge");
    expect(Array.from(cleanSearch("x".repeat(100)))).toHaveLength(galleryLimits.searchMax);
    expect(readFilters("?q=%20%20bao%20%20bab%20").q).toBe("bao bab");
  });

  it("n'acceptent une recherche qu'à partir de deux caractères", () => {
    expect(isSearchable("a")).toBe(false);
    expect(isSearchable(" a ")).toBe(false);
    expect(isSearchable("ab")).toBe(true);
  });

  it("sont écrits sans le tri par défaut, et gardent les autres paramètres", () => {
    expect(writeFilters("?utm=x", { ...noFilters, country: "SN", sort: "old" })).toBe("?utm=x&country=SN&sort=old");
    expect(writeFilters("?country=SN&sort=old", { ...noFilters, country: "SN" })).toBe("?country=SN");
    expect(writeFilters("?country=SN", noFilters)).toBe("");
    expect(writeFilters("", { ...noFilters, q: "a" })).toBe("");
  });

  it("donnent toujours le même texte pour la même sélection", () => {
    const filters = { country: "SN", continent: null, tree: 4, q: "baobab", sort: "old" as const };

    expect(filterQuery(filters)).toBe("country=SN&tree=4&q=baobab&sort=old");
    expect(filterQuery(readFilters(`?${filterQuery(filters)}`))).toBe(filterQuery(filters));
    expect(filterQuery(noFilters)).toBe("");
  });

  it("comptent ce qui est posé, le tri compris", () => {
    expect(activeFilters(noFilters)).toBe(0);
    expect(hasFilters(noFilters)).toBe(false);
    expect(activeFilters({ country: "SN", continent: "AF", tree: 4, q: "ba", sort: "old" })).toBe(5);
    expect(hasFilters({ ...noFilters, sort: "old" })).toBe(true);
  });
});

describe("les paramètres de la route", () => {
  const parse = (query: Record<string, string>) => galleryQuerySchema.safeParse(query);

  it("acceptent la langue seule, et tous les filtres", () => {
    expect(parse({ locale: "fr" }).success).toBe(true);
    expect(
      parse({ locale: "en", country: "SN", continent: "AF", tree: "4", q: "baobab", sort: "old", planter: id, cursor: "abc_-1" }),
    ).toMatchObject({ success: true, data: { tree: 4, q: "baobab", sort: "old", planter: id } });
  });

  it("nettoient la recherche avant de la mesurer", () => {
    expect(parse({ locale: "fr", q: "  baobab \n rouge " })).toMatchObject({ data: { q: "baobab rouge" } });
  });

  it.each([
    ["sans langue", {}],
    ["avec une langue inconnue", { locale: "zz" }],
    ["avec un paramètre inconnu", { locale: "fr", status: "pending" }],
    ["avec une recherche d'une lettre", { locale: "fr", q: "a" }],
    ["avec une recherche trop longue", { locale: "fr", q: "x".repeat(61) }],
    ["avec un planteur qui n'est pas un identifiant", { locale: "fr", planter: "1 or 1=1" }],
    ["avec un curseur aux caractères interdits", { locale: "fr", cursor: "a'; --" }],
    ["avec un curseur trop long", { locale: "fr", cursor: "a".repeat(201) }],
    ["avec un tri inconnu", { locale: "fr", sort: "random" }],
    ["avec une espèce hors de la plage", { locale: "fr", tree: "40000" }],
  ])("refusent une demande %s", (_label, query) => {
    expect(parse(query as Record<string, string>).success).toBe(false);
  });

  it("n'acceptent comme page numérotée que 2 à 50, sans zéro devant", () => {
    expect(galleryPageSchema.parse("2")).toBe(2);
    expect(galleryPageSchema.parse("50")).toBe(galleryLimits.maxPages);
    for (const bad of ["0", "1", "51", "02", "-3", "1e1", "abc", "", "5 ", "100"]) {
      expect(galleryPageSchema.safeParse(bad).success, bad).toBe(false);
    }
  });

  it("n'acceptent comme profil qu'un identifiant", () => {
    expect(profileParamsSchema.safeParse({ id }).success).toBe(true);
    expect(profileParamsSchema.safeParse({ id: "awa" }).success).toBe(false);
    expect(profileParamsSchema.safeParse({ id, extra: 1 }).success).toBe(false);
  });
});

describe("les cartes", () => {
  const photo = (path: string) => `https://fichiers.test/photos/${path}`;
  const avatar = (path: string) => `https://fichiers.test/avatars/${path}`;
  const row: GalleryRow = {
    id,
    tree_type_id: 4,
    other_tree_label: null,
    country_code: "SN",
    city: "Kafountine",
    planted_on: "2026-12-10",
    message: "Pour ma fille",
    planter_id: other,
    planter_first_name: "Awa",
    planter_last_name: "Diatta",
    planter_avatar_path: "awa.webp",
    photo_thumbnail_path: "a-480.webp",
    photo_medium_path: "a-960.webp",
    photo_dominant_color: "#2e9e65",
    photo_width: 960,
    photo_height: 720,
    tree_names: { fr: "Baobab", en: "Baobab tree" },
    country_names: { fr: "Sénégal", en: "Senegal" },
  };

  it("rendent l'espèce et le pays dans la langue demandée", () => {
    expect(toCard(row, "en", { photo, avatar })).toMatchObject({ tree: "Baobab tree", country: "Senegal" });
    expect(toCard(row, "fr", { photo, avatar })).toMatchObject({ tree: "Baobab", country: "Sénégal" });
  });

  it("retombent sur le français quand la langue manque", () => {
    expect(toCard(row, "wo", { photo, avatar })).toMatchObject({ tree: "Baobab", country: "Sénégal" });
  });

  it("préfèrent le libellé écrit par la personne quand l'espèce est « Autre »", () => {
    expect(toCard({ ...row, other_tree_label: "Dattier du désert" }, "fr", { photo, avatar }).tree).toBe(
      "Dattier du désert",
    );
  });

  it("n'emportent que ce que la carte montre", () => {
    const card = toCard(row, "fr", { photo, avatar });

    expect(card.planter).toEqual({ id: other, name: "Awa Diatta", avatar: avatar("awa.webp") });
    expect(card.photo.thumbnail.src).toBe(photo("a-480.webp"));
    expect(Object.keys(card).sort()).toEqual(
      ["city", "country", "id", "message", "photo", "plantedOn", "planter", "tree"].sort(),
    );
  });

  it("gardent un arbre dont le planteur a supprimé son compte, sans planteur", () => {
    const card = toCard({ ...row, planter_id: null, planter_first_name: null, planter_last_name: null }, "fr", {
      photo,
      avatar,
    });

    expect(card.planter).toBeNull();
  });

  it("coupent le message à la longueur de la carte", () => {
    const card = toCard({ ...row, message: "mot ".repeat(100) }, "fr", { photo, avatar });

    expect(Array.from(card.message ?? "").length).toBeLessThanOrEqual(galleryLimits.messageChars);
    expect(card.message?.endsWith("…")).toBe(true);
  });

  it("composent le nom avec ce qui existe", () => {
    expect(fullName("Awa", "Diatta")).toBe("Awa Diatta");
    expect(fullName("Awa", null)).toBe("Awa");
    expect(fullName(null, null)).toBe("");
  });

  it("refusent une couleur qui finirait mal dans une propriété de style", () => {
    for (const bad of ["red", "#fff", "#2E9E65", "url(x)", "#2e9e65;x:y"]) {
      expect(galleryRowSchema.safeParse({ ...row, photo_dominant_color: bad }).success, bad).toBe(false);
    }
    expect(galleryRowSchema.safeParse({ ...row, photo_dominant_color: null }).success).toBe(true);
  });
});

describe("les données structurées d'un profil", () => {
  const profile: PublicProfile = {
    id,
    name: "Awa Diatta",
    avatar: "https://fichiers.test/avatars/awa.webp",
    country: "Sénégal",
    city: "Kafountine",
    bio: "Je plante.",
    joinedOn: "2026-11-02",
    trees: 3,
  };
  const context = { url: `https://site.test/fr/profil/${id}`, name: "Awa Diatta", site: "PlanteleMonde" };

  it("décrivent une personne avec ce qu'elle a accepté de montrer", () => {
    expect(personData(profile, context)).toEqual({
      "@context": "https://schema.org",
      "@type": "Person",
      name: "Awa Diatta",
      url: context.url,
      image: profile.avatar,
      description: "Je plante.",
      address: { "@type": "PostalAddress", addressLocality: "Kafountine", addressCountry: "Sénégal" },
      memberOf: { "@type": "Organization", name: "PlanteleMonde" },
    });
  });

  it("n'écrivent que ce qui existe", () => {
    const data = personData({ ...profile, avatar: null, bio: null, country: null, city: null }, context);

    expect(Object.keys(data).sort()).toEqual(["@context", "@type", "memberOf", "name", "url"]);
  });

  it("n'exposent ni la date d'inscription ni le nombre d'arbres, ni l'identifiant seul", () => {
    expect(JSON.stringify(personData(profile, context))).not.toMatch(/2026-11-02|joinedOn|trees/);
  });

  it("rendent le JSON sûr pour une balise <script>", () => {
    const text = serializeStructuredData({ bio: "</script><script>alert(1)</script> & \u2028 \u2029 >" });

    expect(text).not.toMatch(/[<>&\u2028\u2029]/);
    // Le contenu n'a pas changé pour qui lit le JSON.
    expect(JSON.parse(text)).toEqual({ bio: "</script><script>alert(1)</script> & \u2028 \u2029 >" });
  });
});

describe("la relecture des pages préparées", () => {
  it("vaut 60 secondes, dans les trois pages comme dans le service", () => {
    // Next lit `revalidate` dans le fichier sans l'évaluer : la valeur y est écrite en toutes lettres.
    expect(GALLERY_REVALIDATE_SECONDS).toBe(60);
    for (const file of [
      "src/app/[locale]/galerie/page.tsx",
      "src/app/[locale]/galerie/page/[page]/page.tsx",
      "src/app/[locale]/profil/[id]/page.tsx",
    ]) {
      expect(readFileSync(file, "utf8"), file).toContain(`export const revalidate = ${GALLERY_REVALIDATE_SECONDS};`);
    }
  });
});
