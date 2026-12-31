// Ce que le Service Worker a le droit de garder : la règle est le refus.
import { describe, expect, it } from "vitest";

import {
  cacheKind,
  isStorable,
  localeOf,
  offlinePageUrl,
  offlineWizardUrl,
  warmKind,
} from "@/lib/offline/cache-policy";

const config = { origin: "https://www.plantelemonde.com", supabaseOrigin: "https://base.supabase.co" };

function kind(address: string, { method = "GET", navigation = false, headers = {} as Record<string, string> } = {}) {
  const url = new URL(address, config.origin);
  return cacheKind({ url, method, navigation, headers: new Headers(headers) }, config);
}

const page = (address: string) => kind(address, { navigation: true });

describe("jamais en cache", () => {
  it.each([
    "/api/auth/session",
    "/api/auth/callback?code=abc",
    "/api/plantations",
    "/api/plantations/0b8e4a52-9d0c-4b6e-8c0e-2f5d7a1b9c33",
    "/api/notifications",
    "/api/admin/plantations",
    "/api/payments/webhook",
    "/api/contact",
    "/api/references/country-at",
    "/api/map/places?q=dakar",
  ])("%s", (address) => {
    expect(kind(address)).toBe("network");
    expect(page(address)).toBe("network");
    expect(warmKind(new URL(address, config.origin), config)).toBeNull();
  });

  it.each([
    "/fr/dashboard",
    "/en/dashboard/trees",
    "/fr/admin",
    "/fr/admin/utilisateurs",
    "/en/plant",
    "/fr/planter",
    "/fr/connexion",
    "/en/login",
    "/fr/reinitialiser-mot-de-passe",
    "/fr/profil/0b8e4a52-9d0c-4b6e-8c0e-2f5d7a1b9c33",
    "/fr/page-inconnue",
  ])("la page %s", (address) => {
    expect(["wizard", "uncached-page"]).toContain(page(address));
    expect(warmKind(new URL(address, config.origin), config)).toBeNull();
    // Une requête de script vers la même adresse passe sans que rien n'y touche.
    expect(kind(address)).toBe("network");
  });

  it("aucun envoi, quelle que soit l'adresse", () => {
    for (const method of ["POST", "PATCH", "DELETE", "PUT", "HEAD"]) {
      expect(kind("/api/gallery", { method })).toBe("network");
      expect(kind("/fr", { method, navigation: true })).toBe("network");
    }
  });

  it("aucune requête qui porte un jeton", () => {
    expect(kind("/api/gallery", { headers: { authorization: "Bearer x" } })).toBe("network");
  });

  it.each([
    "https://base.supabase.co/auth/v1/token",
    "https://base.supabase.co/rest/v1/profiles",
    "https://base.supabase.co/storage/v1/object/sign/plantation-private/a.webp?token=x",
    "https://base.supabase.co/storage/v1/object/public/avatars/awa.webp",
    "https://ailleurs.example/storage/v1/object/public/plantation-public/a.webp",
    "http://tile.openstreetmap.org/1/2/3.png",
    "https://challenges.cloudflare.com/turnstile/v0/api.js",
  ])("%s", (address) => {
    expect(kind(address)).toBe("network");
  });

  it("sans projet Supabase connu, aucune image d'ailleurs", () => {
    const url = new URL("https://base.supabase.co/storage/v1/object/public/plantation-public/a.webp");

    expect(cacheKind({ url, method: "GET", navigation: false, headers: new Headers() }, { ...config, supabaseOrigin: null }))
      .toBe("network");
  });
});

describe("gardé", () => {
  it.each([
    "/fr",
    "/en",
    "/fr/carte",
    "/en/map",
    "/fr/galerie",
    "/fr/galerie/page/3",
    "/en/gallery/page/2",
    "/fr/statistiques",
    "/en/statistics/countries/2",
    "/fr/a-propos",
    "/en/partners",
    "/fr/contact/",
    "/fr/sponsoring",
    "/en/shop",
    "/fr/mentions-legales",
  ])("la page publique %s", (address) => {
    expect(page(address)).toBe("page");
  });

  it.each([
    ["/_next/static/chunks/a.js", "static"],
    ["/icons/icon-192.png", "static"],
    ["/images/decor/paysage.svg", "static"],
    ["/api/statistics/summary", "api"],
    ["/api/gallery?page=1", "api"],
    ["/api/map/plantations?bbox=1,2,3,4", "api"],
    ["/api/map/plantations/0b8e4a52-9d0c-4b6e-8c0e-2f5d7a1b9c33", "api"],
    ["/api/map/cities?q=zig", "api"],
    ["/api/references/countries?locale=fr", "reference"],
    ["/api/references/tree-types?locale=en", "reference"],
    ["https://tile.openstreetmap.org/5/1/2.png", "tile"],
    ["https://a.tile.openstreetmap.org/5/1/2.png", "tile"],
    ["https://base.supabase.co/storage/v1/object/public/plantation-public/x/a.webp", "photo"],
    ["https://base.supabase.co/storage/v1/object/public/partner-logos/a.webp", "photo"],
  ])("%s", (address, expected) => {
    expect(kind(address)).toBe(expected);
  });

  it("les données de navigation interne ne sont pas des pages", () => {
    expect(kind("/fr/galerie?_rsc=1")).toBe("network");
  });

  it("d'avance, seulement ce qui le serait à la visite, et sur ce site", () => {
    const warm = (address: string) => warmKind(new URL(address, config.origin), config);

    expect(warm("/fr/galerie")).toBe("page");
    expect(warm("/_next/static/chunks/a.js")).toBe("static");
    expect(warm("/api/references/countries?locale=fr")).toBe("reference");
    expect(warm("/api/statistics/summary")).toBe("api");
    expect(warm("https://tile.openstreetmap.org/5/1/2.png")).toBeNull();
    expect(warm("/sw.js")).toBeNull();
  });
});

describe("pages de repli", () => {
  it("sont dans la langue de l'adresse demandée, qu'elles retiennent", () => {
    expect(offlinePageUrl(new URL("/en/dashboard/trees?statut=a", config.origin))).toBe(
      "/en/offline?from=%2Fen%2Fdashboard%2Ftrees%3Fstatut%3Da",
    );
    expect(offlinePageUrl(new URL("/fr/profil", config.origin))).toBe("/fr/hors-ligne?from=%2Ffr%2Fprofil");
    expect(offlineWizardUrl(new URL("/en/plant", config.origin))).toBe("/en/offline/plant");
    expect(offlineWizardUrl(new URL("/fr/planter", config.origin))).toBe("/fr/hors-ligne/planter");
    expect(localeOf("/autre")).toBe("fr");
  });
});

describe("réponses", () => {
  const response = (status: number, cacheControl?: string) =>
    new Response(null, { status, headers: cacheControl ? { "cache-control": cacheControl } : {} });

  it("se garde si elle est réussie et publique", () => {
    expect(isStorable(response(200))).toBe(true);
    expect(isStorable(response(200, "public, max-age=3600"))).toBe(true);
  });

  it.each([
    response(200, "no-store"),
    response(200, "private, max-age=0"),
    response(404),
    response(500),
    response(206),
  ])("ne se garde pas (%#)", (refused) => {
    expect(isStorable(refused)).toBe(false);
  });
});
