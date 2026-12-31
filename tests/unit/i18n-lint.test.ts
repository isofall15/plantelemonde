// @vitest-environment node
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();

async function violations(jsx: string, filePath = "src/components/home/fixture.tsx") {
  const [result] = await eslint.lintText(`export const Fixture = () => ${jsx};\n`, { filePath });
  const messages = result?.messages ?? [];
  expect(messages.filter((message) => message.fatal)).toEqual([]);
  return messages.filter((message) => message.ruleId === "react/jsx-no-literals");
}

describe("règle ESLint react/jsx-no-literals", { timeout: 60_000 }, () => {
  it.each([
    "<p>Bonjour</p>",
    '<p>{"Bonjour"}</p>',
    "<p>{`Bonjour`}</p>",
    '<button type="button">Planter un arbre</button>',
    "<>Sponsoriser un arbre</>",
    "<span>:</span>",
  ])("refuse %s", async (jsx) => {
    expect(await violations(jsx)).toHaveLength(1);
  });

  it.each([
    "<p>{t}</p>",
    '<p className="text-body">{t}</p>',
    '<input type="email" />',
    "<span>·</span>",
    "<span>—</span>",
    "<span>/</span>",
    "<span>%</span>",
  ])("accepte %s", async (jsx) => {
    expect(await violations(jsx)).toEqual([]);
  });

  it.each(["src/components/ui/styleguide/fixture.tsx", "src/app/[locale]/styleguide/page.tsx"])(
    "ne s'applique pas à %s, outil interne en français",
    async (filePath) => {
      expect(await violations("<p>Bonjour</p>", filePath)).toEqual([]);
    },
  );
});
