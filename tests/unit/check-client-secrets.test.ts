// @vitest-environment node
import { describe, expect, it } from "vitest";

import { findLeaks, secretNames } from "../../scripts/check-client-secrets.mjs";

const jwt = (role: string) =>
  ["eyJhbGciOiJIUzI1NiJ9", Buffer.from(JSON.stringify({ role, iss: "supabase-demo" })).toString("base64url"), "signature-de-test"].join(".");

const env = { SUPABASE_SERVICE_ROLE_KEY: "cle-de-service-de-test", IP_HASH_SALT: "sel-de-test-long", CRON_SECRET: "x" };

describe("secrets dans les fichiers servis", () => {
  it("trouve la valeur d'une variable secrète, sans la recopier", () => {
    const leaks = findLeaks(`const k="cle-de-service-de-test";`, env);
    expect(leaks).toEqual(["SUPABASE_SERVICE_ROLE_KEY"]);
    expect(JSON.stringify(leaks)).not.toContain("cle-de-service");
  });

  it("trouve un jeton au rôle service_role et une clé secrète, même hors des variables", () => {
    expect(findLeaks(`a="${jwt("service_role")}"`, {})).toEqual(["jeton au rôle service_role"]);
    expect(findLeaks(`a="sb_secret_${"a".repeat(24)}"`, {})).toEqual(["clé secrète Supabase"]);
  });

  it("laisse passer la clé publique et le nom seul d'une variable", () => {
    expect(findLeaks(`a="${jwt("anon")}";b="SUPABASE_SERVICE_ROLE_KEY"`, env)).toEqual([]);
  });

  it("ne cherche pas une valeur trop courte pour être un secret", () => {
    expect(findLeaks("x", env)).toEqual([]);
  });

  it("couvre toutes les variables secrètes du fichier d'exemple", async () => {
    const { readFileSync } = await import("node:fs");
    const declared = [...readFileSync(".env.example", "utf8").matchAll(/^([A-Z_]+)=/gm)]
      .map((match) => match[1]!)
      // Réglages sans secret : expéditeur, destinataire des alertes, adresse publique de l'API SasPay.
      .filter((name) => !name.startsWith("NEXT_PUBLIC_") && !["EMAIL_FROM", "CONTACT_NOTIFICATION_TO", "SASPAY_API_URL"].includes(name));
    expect([...secretNames].sort()).toEqual(declared.sort());
  });
});
