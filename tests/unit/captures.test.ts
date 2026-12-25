// Sur les captures, « Kafountine » s'écrit « Diannah » (docs/DECISIONS.md, D-134).
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { diannahInDocument } from "../e2e/helpers/captures";

const folder = resolve(process.cwd(), "tests/e2e");
const specs = readdirSync(folder).filter((name) => name.endsWith(".visual.spec.ts"));

describe("captures du site", () => {
  it("écrit « Diannah » partout, sans le répéter dans l'adresse", () => {
    document.body.innerHTML = `
      <p>Diannah, Kafountine, Ziguinchor, Sénégal</p>
      <p>Kafountine, Kiribati</p>
      <input value="Kafountine" placeholder="Kafountine">
      <textarea>Je plante à Kafountine.</textarea>`;

    diannahInDocument();

    const [address, place] = [...document.querySelectorAll("p")].map((paragraph) => paragraph.textContent);
    expect(address).toBe("Diannah, Ziguinchor, Sénégal");
    expect(place).toBe("Diannah, Kiribati");
    expect(document.querySelector("input")!.value).toBe("Diannah");
    expect(document.querySelector("input")!.placeholder).toBe("Diannah");
    expect(document.querySelector("textarea")!.value).toBe("Je plante à Diannah.");
  });

  it("le fait avant chaque capture de référence", () => {
    expect(specs.length).toBeGreaterThan(0);
    for (const name of specs) {
      const lines = readFileSync(resolve(folder, name), "utf8").split(/\r?\n/);
      const unready = lines.filter(
        (line, index) => line.includes("toHaveScreenshot(") && lines[index - 1]?.trim() !== "await writeDiannah(page);",
      );
      expect(unready, name).toEqual([]);
    }
  });
});
