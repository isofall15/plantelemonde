// @vitest-environment node
import { readdirSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

import { defaultLocale, getDirection, isPreviewLocale, locales } from "@/i18n/locales";
import { routing } from "@/i18n/routing";

// La configuration lit l'environnement au chargement : chaque variante la recharge.
async function loadRouting(env: Record<string, string>) {
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  vi.resetModules();
  return (await import("@/i18n/routing")).routing;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("langues", () => {
  it("sert le français et l'anglais, français par défaut", () => {
    expect(routing.locales).toEqual(["fr", "en"]);
    expect(routing.defaultLocale).toBe("fr");
    expect(defaultLocale).toBe("fr");
  });

  it("préfixe toujours l'URL par la langue", () => {
    expect(routing.localePrefix).toBe("always");
  });

  it.each(["", "0", "true"])("garde l'arabe désactivé avec NEXT_PUBLIC_I18N_PREVIEW_AR=%j", async (value) => {
    const loaded = await loadRouting({ NEXT_PUBLIC_I18N_PREVIEW_AR: value });
    expect(loaded.locales).toEqual(["fr", "en"]);
  });

  it("n'active l'arabe qu'avec NEXT_PUBLIC_I18N_PREVIEW_AR=1", async () => {
    const loaded = await loadRouting({ NEXT_PUBLIC_I18N_PREVIEW_AR: "1" });
    expect(loaded.locales).toEqual(["fr", "en", "ar"]);
  });

  it("ne déclare l'arabe que comme langue à l'essai", () => {
    expect(locales).not.toContain("ar");
    expect(isPreviewLocale("ar")).toBe(true);
    expect(isPreviewLocale("fr")).toBe(false);
    expect(isPreviewLocale("en")).toBe(false);
  });
});

describe("direction du texte", () => {
  it.each([
    ["fr", "ltr"],
    ["en", "ltr"],
    ["ar", "rtl"],
  ] as const)("%s s'écrit en %s", (locale, direction) => {
    expect(getDirection(locale)).toBe(direction);
  });
});

describe("cookie NEXT_LOCALE", () => {
  it("est SameSite=Lax et gardé un an", () => {
    expect(routing.localeCookie).toMatchObject({
      name: "NEXT_LOCALE",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
    });
  });

  it.each([
    ["production", true],
    ["development", false],
  ])("en %s, Secure vaut %s", async (environment, secure) => {
    const loaded = await loadRouting({ NODE_ENV: environment });
    expect(loaded.localeCookie).toMatchObject({ secure });
  });
});

describe("URL localisées", () => {
  const pathnames = routing.pathnames as Record<string, string | { fr: string; en: string }>;
  const urlFor = (folder: string, locale: "fr" | "en") => {
    const entry = pathnames[folder];
    return typeof entry === "string" ? entry : entry?.[locale];
  };

  it.each([
    ["planter", "plant"],
    ["carte", "map"],
    ["galerie", "gallery"],
    ["statistiques", "statistics"],
    ["a-propos", "about"],
    ["partenaires", "partners"],
    ["contact", "contact"],
    ["don", "donate"],
    ["marketplace", "marketplace"],
    ["boutique", "shop"],
    ["profil", "profile"],
    ["connexion", "login"],
    ["inscription", "signup"],
    ["verification", "verification"],
    ["mot-de-passe-oublie", "forgot-password"],
    ["reinitialiser-mot-de-passe", "reset-password"],
  ])("/%s en français, /%s en anglais", (french, english) => {
    expect(urlFor(`/${french}`, "fr")).toBe(`/${french}`);
    expect(urlFor(`/${french}`, "en")).toBe(`/${english}`);
  });

  it("chaque dossier de page publique a ses URL déclarées", () => {
    const folders = readdirSync("src/app/[locale]", { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("(") && entry.name !== "styleguide")
      .map((entry) => `/${entry.name}`);

    expect(folders.length).toBeGreaterThan(10);
    expect(folders.filter((folder) => !(folder in pathnames))).toEqual([]);
  });
});
