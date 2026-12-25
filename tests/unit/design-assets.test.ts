// @vitest-environment node
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { colors } from "@/constants/color-pairs";

const path = (file: string) => resolve(process.cwd(), file);

// Poids maximal de chaque image de l'habillage, en Ko : les pages doivent rester légères.
const budgets = [
  ["public/images/decor/paysage.svg", 5],
  ["public/images/decor/feuillage.svg", 2],
  ["public/logos/globe-96.webp", 7],
  ["public/logos/globe-160.webp", 10],
  ["public/logos/globe-240.webp", 15],
] as const;

describe("images de l'habillage des pages", () => {
  it.each(budgets)("%s pèse au plus %i Ko", (file, kilobytes) => {
    expect(statSync(path(file)).size).toBeLessThanOrEqual(kilobytes * 1024);
  });

  it("toutes les images appelées par globals.css existent dans public/", () => {
    const css = readFileSync(path("src/styles/globals.css"), "utf8");
    const urls = [...css.matchAll(/url\((\/[^)]+)\)/g)].map((match) => match[1]);

    expect(urls.sort()).toEqual(["/images/decor/paysage.svg"]);
    for (const url of urls) expect(existsSync(path(`public${url}`)), url).toBe(true);
  });

  // Chargé après coup, le feuillage décoratif devenait le « plus grand élément affiché » des pages
  // courtes, une à deux secondes après leur texte : il voyage donc avec la feuille de style.
  it("le feuillage est écrit dans globals.css, identique à son fichier", () => {
    const css = readFileSync(path("src/styles/globals.css"), "utf8");
    const inline = [...css.matchAll(/url\("data:image\/svg\+xml,([^"]+)"\)/g)].map((match) => match[1]!);
    const file = readFileSync(path("public/images/decor/feuillage.svg"), "utf8").trim();

    expect(inline).toHaveLength(1);
    expect(decodeURIComponent(inline[0]!).replaceAll("'", '"')).toBe(file);
  });
});

describe.each(["paysage.svg", "feuillage.svg"])("illustration %s", (file) => {
  const svg = readFileSync(path(`public/images/decor/${file}`), "utf8");

  it("n'emploie que les couleurs de la charte", () => {
    const used = [...svg.matchAll(/#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/gi)].map(([value]) =>
      value.toUpperCase(),
    );
    const charter = new Set<string>(Object.values(colors));

    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((value) => !charter.has(value))).toEqual([]);
  });

  it("ne contient ni script, ni ressource extérieure, ni texte", () => {
    expect(svg).not.toMatch(/<script|<foreignObject|<image|<text|\son\w+=/i);
    // Les seuls liens sont des renvois internes au fichier.
    expect([...svg.matchAll(/href="([^"]*)"/g)].filter(([, target]) => !target?.startsWith("#"))).toEqual([]);
  });
});
