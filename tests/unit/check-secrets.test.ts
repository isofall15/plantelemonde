// @vitest-environment node
import { describe, expect, it } from "vitest";

import { isEnvFile, scanText } from "../../scripts/check-secrets.mjs";

// Les faux secrets sont assemblés à l'exécution, pour que ce fichier ne déclenche pas le contrôle.
const join = (...parts: string[]) => parts.join("");

describe("scanText", () => {
  it.each([
    ["clé privée", join("-----BEGIN ", "PRIVATE KEY-----")],
    ["jeton GitHub", join("ghp_", "a".repeat(36))],
    ["clé d'accès AWS", join("AKIA", "A".repeat(16))],
    ["jeton JWT", join("eyJ", "a".repeat(20), ".eyJ", "b".repeat(20), ".", "c".repeat(20))],
    ["clé secrète Supabase", join("sb_secret_", "a".repeat(24))],
    ["jeton d'accès Supabase", join("sbp_", "a".repeat(40))],
    ["clé de paiement", join("sk_live_", "a".repeat(24))],
    ["clé Resend", join("re_", "a".repeat(8), "_", "b".repeat(20))],
    ["variable secrète renseignée en clair", join("CRON_SECRET", "=", "x".repeat(32))],
  ])("détecte : %s", (name, secret) => {
    expect(scanText(`première ligne\n${secret}\n`)).toContainEqual({ line: 2, name });
  });

  it.each([
    "SUPABASE_SERVICE_ROLE_KEY=",
    "CRON_SECRET=   ",
    "NEXT_PUBLIC_SITE_URL=http://localhost:3000",
    "const key = process.env.SUPABASE_SERVICE_ROLE_KEY;",
    "La clé Service Role ne doit jamais être exposée.",
  ])("ne signale pas : %s", (line) => {
    expect(scanText(line)).toEqual([]);
  });

  it("ne renvoie jamais la valeur détectée", () => {
    const secret = join("ghp_", "z".repeat(36));
    expect(JSON.stringify(scanText(secret))).not.toContain(secret);
  });
});

describe("isEnvFile", () => {
  it.each([".env", ".env.local", ".env.production", "apps/web/.env.test"])("refuse %s", (path) => {
    expect(isEnvFile(path)).toBe(true);
  });

  it.each([".env.example", "src/lib/env.ts", "docs/environnement.md"])("accepte %s", (path) => {
    expect(isEnvFile(path)).toBe(false);
  });
});
