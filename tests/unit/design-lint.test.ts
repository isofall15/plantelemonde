// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";

import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();
const designRules = new Set(["no-restricted-syntax", "no-restricted-imports"]);

async function violations(code: string, filePath = "src/components/home/fixture.tsx") {
  const [result] = await eslint.lintText(code, { filePath });
  const messages = result?.messages ?? [];
  expect(messages.filter((message) => message.fatal)).toEqual([]);
  return messages.filter((message) => message.ruleId && designRules.has(message.ruleId));
}

const withClass = (classes: string) =>
  `export const Fixture = () => <p className="${classes}">x</p>;\n`;

describe("règles ESLint du design system", { timeout: 60_000 }, () => {
  it.each([
    "text-[17px]",
    "text-[1.1rem]",
    "text-[.9em]",
    "md:text-[20px]",
    "p-4 text-[length:var(--taille)]",
    "text-[clamp(1rem,2vw,2rem)]",
    "[font-size:17px]",
  ])("détecte la taille arbitraire %s", async (classes) => {
    expect(await violations(withClass(classes))).toHaveLength(1);
  });

  it.each(["text-xs", "text-sm", "text-base", "text-lg", "text-xl", "text-3xl", "lg:text-2xl"])(
    "détecte la taille hors échelle %s",
    async (classes) => {
      expect(await violations(withClass(classes))).toHaveLength(1);
    },
  );

  it("détecte une taille arbitraire dans un gabarit de chaîne", async () => {
    const code = "export const classes = (extra: string) => `text-[17px] ${extra}`;\n";
    expect(await violations(code)).toHaveLength(1);
  });

  it("détecte une taille arbitraire passée à cn()", async () => {
    const code = 'declare const cn: (...v: string[]) => string;\nexport const c = cn("p-4", "text-[15px]");\n';
    expect(await violations(code)).toHaveLength(1);
  });

  it("détecte une taille de texte en style en ligne", async () => {
    const code = "export const Fixture = () => <p style={{ fontSize: 17 }}>x</p>;\n";
    expect(await violations(code)).toHaveLength(1);
  });

  it.each(["rounded-[10px]", "rounded-t-[3px]", "md:rounded-ss-[5px]"])(
    "détecte le rayon arbitraire %s",
    async (classes) => {
      expect(await violations(withClass(classes))).toHaveLength(1);
    },
  );

  it.each([
    "text-h1",
    "text-h2 text-dark",
    "text-body text-primary",
    "text-button text-center",
    "text-caption text-error-text",
    "text-gray text-balance",
    "rounded-lg rounded-full",
  ])("accepte %s", async (classes) => {
    expect(await violations(withClass(classes))).toEqual([]);
  });

  it.each(["ml-2", "md:pr-4", "-left-1", "right-0", "pl-[3px]", "text-right", "md:text-left", "rounded-tl-md", "border-l", "float-right"])(
    "détecte la classe physique %s, qui ne suit pas le sens d'écriture",
    async (classes) => {
      expect(await violations(withClass(classes))).toHaveLength(1);
    },
  );

  it.each(["ms-2 pe-4", "start-0 end-2", "text-start", "rounded-ss-md border-s", "border-red-500 rounded-lg", "inset-inline-0"])(
    "accepte la classe logique %s",
    async (classes) => {
      expect(await violations(withClass(classes))).toEqual([]);
    },
  );

  it("aucune feuille de style ne place par la gauche ou la droite", () => {
    const physical = /(?:^|[\s;{])(?:(?:margin|padding|border)-(?:left|right)[\w-]*|left|right)\s*:|text-align\s*:\s*(?:left|right)/m;
    for (const file of readdirSync("src/styles").filter((name) => name.endsWith(".css"))) {
      expect(readFileSync(`src/styles/${file}`, "utf8"), file).not.toMatch(physical);
    }
  });

  it("détecte une balise img directe", async () => {
    const code = 'export const Fixture = () => <img src="/a.webp" alt="Un baobab" />;\n';
    const found = await violations(code);
    expect(found).toHaveLength(1);
    expect(found[0]?.message).toContain("MediaFrame");
  });

  it.each(["next/image", "next/legacy/image"])("détecte l'import de %s", async (module) => {
    const code = `import Image from "${module}";\nexport default Image;\n`;
    expect(await violations(code)).toHaveLength(1);
  });

  it.each([
    "src/components/ui/media-frame.tsx",
    "src/components/ui/media-image.tsx",
    "src/components/ui/avatar.tsx",
    "src/components/layout/site-logo.tsx",
  ])(
    "autorise la balise img dans %s",
    async (filePath) => {
      const code = 'export const Fixture = () => <img src="/a.webp" alt="Un baobab" />;\n';
      expect(await violations(code, filePath)).toEqual([]);
    },
  );

  it("continue d'interdire les tailles arbitraires dans MediaFrame", async () => {
    expect(await violations(withClass("text-[17px]"), "src/components/ui/media-frame.tsx")).toHaveLength(1);
  });
});

// docs/DESIGN.md, 4 : toutes les images ont le même rayon, celui de MediaFrame. Seule exception,
// `rounded-none` : au bord d’une carte, c’est la carte qui arrondit.
describe("rayons des images", () => {
  it("aucun appel à MediaFrame ne change son rayon", () => {
    const changed = readdirSync("src", { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .flatMap((file) =>
        (readFileSync(`src/${file}`, "utf8").match(/<MediaFrame\b[\s\S]*?\/>/g) ?? [])
          .filter((call) => /className="[^"]*\brounded(?!-none\b)/.test(call))
          .map(() => file.replaceAll("\\", "/")),
      );

    expect(changed).toEqual([]);
  });
});
