// @vitest-environment node
// Chaque configuration des essais navigateur doit trouver les siens : une exclusion posée dans la
// configuration principale se transmet à celles qui la reprennent.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../../", import.meta.url));
const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");

/** La liste des essais d'une configuration, sans serveur ni navigateur. Playwright échoue s'il n'en trouve aucun. */
function list(config: string): string[] {
  const output = execFileSync(process.execPath, [cli, "test", "-c", config, "--list"], {
    cwd: root,
    encoding: "utf8",
    // Sans Supabase : la liste ne dépend pas de la base.
    env: { ...process.env, E2E_SUPABASE: "" },
  });
  return output.split("\n").filter((line) => line.includes("›"));
}

describe("configurations Playwright", () => {
  it("les essais de droite à gauche sont trouvés, aux trois tailles d'écran", { timeout: 90_000 }, () => {
    const tests = list("playwright.rtl.config.ts");
    for (const screen of ["mobile", "tablet", "desktop"]) {
      expect(tests.some((line) => line.includes(`[${screen}]`) && line.includes("rtl.spec.ts")), screen).toBe(true);
    }
  });

  it("la suite principale les écarte, et ne publie de contenus qu'en dernier", { timeout: 90_000 }, () => {
    const tests = list("playwright.config.ts");
    expect(tests.filter((line) => line.includes("rtl.spec.ts"))).toEqual([]);
    const published = tests.filter((line) => line.includes("admin-content.spec.ts"));
    expect(published.length).toBeGreaterThan(0);
    expect(published.filter((line) => !line.includes("[contenus]"))).toEqual([]);
    // L'audit d'accessibilité publie lui aussi des actualités et une boutique d'essai.
    const audited = tests.filter((line) => line.includes("accessibility.spec.ts"));
    expect(audited.length).toBeGreaterThan(0);
    expect(audited.filter((line) => !line.includes("[contenus]"))).toEqual([]);
  });
});
