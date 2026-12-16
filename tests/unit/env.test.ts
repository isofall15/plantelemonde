// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { getPublicEnv, parseEnv, publicEnvSchema, serverEnvSchema } from "@/lib/env";
import { getServerEnv, validateEnvAtStartup } from "@/lib/env.server";

const validPublic = {
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key",
};
const validServer = {
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
  IP_HASH_SALT: "sel-de-test-unitaire",
};

function stubAll(values: Record<string, string>) {
  for (const [key, value] of Object.entries(values)) vi.stubEnv(key, value);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("parseEnv", () => {
  it.each(Object.keys(validPublic))("signale explicitement l'absence de %s", (key) => {
    const source = { ...validPublic, [key]: undefined };
    expect(() => parseEnv(publicEnvSchema, source)).toThrow(`${key} : manquante`);
  });

  it("signale explicitement l'absence d'une variable serveur obligatoire", () => {
    expect(() => parseEnv(serverEnvSchema, {})).toThrow("SUPABASE_SERVICE_ROLE_KEY : manquante");
  });

  it("refuse un sel d'empreinte IP trop court", () => {
    expect(() => parseEnv(serverEnvSchema, { ...validServer, IP_HASH_SALT: "court" })).toThrow(
      "IP_HASH_SALT : format invalide",
    );
  });

  it.each(["", "   "])("traite la valeur %j comme une absence", (value) => {
    const source = { ...validPublic, NEXT_PUBLIC_SUPABASE_ANON_KEY: value };
    expect(() => parseEnv(publicEnvSchema, source)).toThrow(
      "NEXT_PUBLIC_SUPABASE_ANON_KEY : manquante",
    );
  });

  it.each(["pas-une-url", "javascript:alert(1)", "ftp://example.com"])(
    "refuse l'URL %s",
    (value) => {
      const source = { ...validPublic, NEXT_PUBLIC_SITE_URL: value };
      expect(() => parseEnv(publicEnvSchema, source)).toThrow(
        "NEXT_PUBLIC_SITE_URL : format invalide",
      );
    },
  );

  it("liste toutes les variables en défaut en une seule fois", () => {
    expect(() => parseEnv(publicEnvSchema, {})).toThrow(
      /NEXT_PUBLIC_SITE_URL[\s\S]*NEXT_PUBLIC_SUPABASE_URL[\s\S]*NEXT_PUBLIC_SUPABASE_ANON_KEY/,
    );
  });

  it("ne recopie jamais une valeur dans le message d'erreur", () => {
    const source = { ...validPublic, NEXT_PUBLIC_SITE_URL: "valeur-confidentielle" };
    expect(() => parseEnv(publicEnvSchema, source)).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining("valeur-confidentielle") }),
    );
  });

  it("accepte l'absence des variables facultatives, y compris vides", () => {
    const parsed = parseEnv(serverEnvSchema, { ...validServer, CRON_SECRET: "" });
    expect(parsed.SUPABASE_SERVICE_ROLE_KEY).toBe("test-service-role-key");
    expect(parsed.CRON_SECRET).toBeUndefined();
  });
});

describe("séparation entre variables publiques et serveur", () => {
  it.each(Object.keys(serverEnvSchema.shape))("%s est absente du schéma public", (key) => {
    expect(publicEnvSchema.shape).not.toHaveProperty(key);
  });

  it("le schéma public ne contient que des clés NEXT_PUBLIC_", () => {
    for (const key of Object.keys(publicEnvSchema.shape)) {
      expect(key).toMatch(/^NEXT_PUBLIC_/);
    }
  });

  it("le schéma serveur ne contient aucune clé NEXT_PUBLIC_", () => {
    for (const key of Object.keys(serverEnvSchema.shape)) {
      expect(key).not.toMatch(/^NEXT_PUBLIC_/);
    }
  });

  it("getPublicEnv ne renvoie aucun secret, même présent dans l'environnement", () => {
    stubAll({ ...validPublic, ...validServer });
    expect(getPublicEnv()).not.toHaveProperty("SUPABASE_SERVICE_ROLE_KEY");
  });
});

describe("validateEnvAtStartup", () => {
  it("lit les variables serveur", () => {
    stubAll(validServer);
    expect(getServerEnv().SUPABASE_SERVICE_ROLE_KEY).toBe("test-service-role-key");
  });

  it("ne dit rien quand la configuration est valide", () => {
    stubAll({ ...validPublic, ...validServer });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(() => validateEnvAtStartup()).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
  });

  it("bloque en production quand la configuration est invalide", () => {
    stubAll({ ...validPublic, SUPABASE_SERVICE_ROLE_KEY: "", NODE_ENV: "production" });
    expect(() => validateEnvAtStartup()).toThrow("SUPABASE_SERVICE_ROLE_KEY : manquante");
  });

  it("avertit sans bloquer en développement", () => {
    stubAll({ ...validPublic, SUPABASE_SERVICE_ROLE_KEY: "", NODE_ENV: "development" });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(() => validateEnvAtStartup()).not.toThrow();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("SUPABASE_SERVICE_ROLE_KEY"));
  });
});
