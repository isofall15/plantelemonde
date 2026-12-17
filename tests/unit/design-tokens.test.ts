// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  colorPairs,
  colors,
  contrastThresholds,
  derivedColors,
  officialColors,
} from "@/constants/color-pairs";
import { contrastRatio, relativeLuminance } from "@/lib/utils/contrast";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

// Nom dans le cahier des charges -> nom du jeton dans le code.
const specNames = {
  Primary: "primary",
  "Primary Light": "primary-light",
  Background: "background",
  Surface: "surface",
  "Text Dark": "dark",
  "Text Gray": "gray",
  Accent: "accent",
  Border: "border",
  Error: "error",
  Success: "success",
} as const;

describe("calcul du contraste", () => {
  it("donne 21:1 entre noir et blanc, quel que soit l'ordre", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#FFFFFF", "#000000")).toBeCloseTo(21, 5);
  });

  it("donne 1:1 pour deux couleurs identiques", () => {
    expect(contrastRatio("#1A7A4A", "#1a7a4a")).toBeCloseTo(1, 5);
  });

  it("retrouve une valeur de référence connue", () => {
    expect(contrastRatio("#767676", "#FFFFFF")).toBeCloseTo(4.54, 2);
  });

  it.each(["#FFF", "rouge", "#GGGGGG", ""])("refuse la valeur %j", (value) => {
    expect(() => relativeLuminance(value)).toThrow("Couleur hexadécimale invalide");
  });
});

describe("palette officielle", () => {
  const specification = read("docs/CAHIER_DES_CHARGES.md");

  it.each(Object.entries(specNames))(
    "%s a la valeur inscrite au cahier des charges",
    (specName, token) => {
      const row = new RegExp(`^\\| ${specName} \\| (#[0-9A-F]{6}) \\|`, "m").exec(specification);
      expect(row, `ligne « ${specName} » introuvable`).not.toBeNull();
      expect(officialColors[token]).toBe(row?.[1]);
    },
  );

  it("ne contient aucune couleur en plus des dix officielles", () => {
    expect(Object.keys(officialColors).sort()).toEqual(Object.values(specNames).sort());
  });
});

describe("jetons CSS", () => {
  const cssColors = Object.fromEntries(
    [...read("src/styles/globals.css").matchAll(/--color-([a-z-]+):\s*(#[0-9a-fA-F]{6});/g)].map(
      ([, token, value]) => [token, value?.toUpperCase()],
    ),
  );

  it("déclare exactement les mêmes couleurs que color-pairs.ts", () => {
    expect(cssColors).toEqual(colors);
  });
});

describe("contraste des paires autorisées (WCAG 2.1 AA)", () => {
  it.each(colorPairs)(
    "$foreground sur $background ($kind) : $usage",
    ({ foreground, background, kind }) => {
      expect(contrastRatio(colors[foreground], colors[background])).toBeGreaterThanOrEqual(
        contrastThresholds[kind],
      );
    },
  );

  it.each(Object.keys(derivedColors))("la dérivée %s est couverte par au moins une paire", (token) => {
    expect(colorPairs.some((p) => p.foreground === token || p.background === token)).toBe(true);
  });

  it.each(["surface", "background"])("le contour d'un champ est mesuré sur %s (WCAG 1.4.11)", (background) => {
    expect(colorPairs).toContainEqual(expect.objectContaining({ foreground: "field", background, kind: "ui" }));
  });

  it("n'autorise jamais l'accent comme couleur de premier plan", () => {
    expect(colorPairs.filter((p) => p.foreground === "accent")).toEqual([]);
  });

  it("n'autorise jamais primary-light, error ou success pour du texte", () => {
    const forbidden = new Set(["primary-light", "error", "success"]);
    expect(colorPairs.filter((p) => p.kind === "text" && forbidden.has(p.foreground))).toEqual([]);
  });
});
