// @vitest-environment node
// Les règles ESLint de sécurité : client Service Role cantonné aux services, pas de HTML injecté.
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();

async function violations(code: string, filePath: string, ruleId: string) {
  const [result] = await eslint.lintText(code, { filePath });
  const messages = result?.messages ?? [];
  expect(messages.filter((message) => message.fatal)).toEqual([]);
  return messages.filter((message) => message.ruleId === ruleId);
}

const importing = (specifier: string) => `import { createAdminSupabase } from "${specifier}";\nexport const client = createAdminSupabase;\n`;

describe("import du client Service Role", { timeout: 60_000 }, () => {
  it.each([
    ["un composant client", `"use client";\n${importing("@/lib/supabase/admin")}`, "src/components/dashboard/fixture.tsx"],
    ["un composant serveur", importing("@/lib/supabase/admin"), "src/components/admin/fixture.tsx"],
    ["une page", importing("@/lib/supabase/admin"), "src/app/[locale]/fixture/page.tsx"],
    ["une route d'API", importing("@/lib/supabase/admin"), "src/app/api/fixture/route.ts"],
    ["un hook", `"use client";\n${importing("@/lib/supabase/admin")}`, "src/hooks/use-fixture.ts"],
    ["un chemin relatif", importing("../../lib/supabase/admin"), "src/components/map/fixture.ts"],
    ["un chemin avec extension", importing("@/lib/supabase/admin.ts"), "src/lib/utils/fixture.ts"],
  ])("est refusé depuis %s", async (_name, code, filePath) => {
    const found = await violations(code, filePath, "no-restricted-imports");

    expect(found).toHaveLength(1);
    expect(found[0]?.message).toContain("Service Role");
  });

  it("est permis depuis src/services/", async () => {
    expect(await violations(importing("@/lib/supabase/admin"), "src/services/security/fixture.ts", "no-restricted-imports")).toEqual([]);
  });

  it.each(["@/lib/supabase/server", "@/lib/supabase/public", "@/lib/supabase/browser"])(
    "les autres clients restent importables : %s",
    async (specifier) => {
      expect(await violations(importing(specifier), "src/components/home/fixture.ts", "no-restricted-imports")).toEqual([]);
    },
  );

  it("src/services/ garde l'interdiction de next/image", async () => {
    const code = 'import Image from "next/image";\nexport const image = Image;\n';

    expect(await violations(code, "src/services/fixture.ts", "no-restricted-imports")).toHaveLength(1);
  });
});

describe("dangerouslySetInnerHTML", { timeout: 60_000 }, () => {
  const code = "export const Fixture = ({ html }: { html: string }) => <div dangerouslySetInnerHTML={{ __html: html }} />;\n";

  it.each(["src/components/home/fixture.tsx", "src/app/[locale]/fixture/page.tsx"])("est refusé dans %s", async (filePath) => {
    expect(await violations(code, filePath, "react/no-danger")).toHaveLength(1);
  });

  it("n'est permis que pour la feuille de style constante du <noscript>", async () => {
    expect(await violations(code, "src/components/layout/no-script-styles.tsx", "react/no-danger")).toEqual([]);
  });
});
