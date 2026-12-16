// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { publicEnvSchema, serverEnvSchema } from "@/lib/env";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const exampleEntries = [...read(".env.example").matchAll(/^([A-Z][A-Z0-9_]*)=(.*)$/gm)].map(
  ([, key, value]) => ({ key, value }),
);
const exampleKeys = exampleEntries.map(({ key }) => key);
const schemaKeys = [...Object.keys(publicEnvSchema.shape), ...Object.keys(serverEnvSchema.shape)];

describe(".env.example", () => {
  it("contient toutes les clés lues par src/lib/env.ts", () => {
    expect(schemaKeys.filter((key) => !exampleKeys.includes(key))).toEqual([]);
  });

  it("ne contient aucune clé absente de src/lib/env.ts", () => {
    expect(exampleKeys.filter((key) => !schemaKeys.includes(key ?? ""))).toEqual([]);
  });

  it("ne déclare chaque clé qu'une seule fois", () => {
    expect(exampleKeys).toHaveLength(new Set(exampleKeys).size);
  });

  it("ne contient aucune valeur", () => {
    expect(exampleEntries.filter(({ value }) => value?.trim() !== "")).toEqual([]);
  });

  // Next.js n'intègre au bundle client que les accès écrits en toutes lettres.
  it.each(Object.keys(publicEnvSchema.shape))("%s est lue littéralement par env.ts", (key) => {
    expect(read("src/lib/env.ts")).toContain(`process.env.${key}`);
  });
});
