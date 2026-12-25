// @vitest-environment node
// Ce qui est installé d'avance par le Service Worker, et le manifeste d'installation.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  collectAssets,
  isNeededOffline,
  offlinePages,
  precacheEntries,
  publicAssets,
  referencesIn,
} from "../../../scripts/build-sw.mjs";
import { colors } from "@/constants/color-pairs";
import { locales } from "@/i18n/locales";
import { localizedPath } from "@/lib/auth/private-paths";
import { contentSecurityPolicy, headerRules, serviceWorkerCsp } from "@/lib/security/headers";

describe("fichiers d'une page", () => {
  it("trouve les fichiers nommés par le HTML, les scripts et les feuilles de style", () => {
    expect(referencesIn('<script src="/_next/static/chunks/a.js"></script> "static/chunks/b~1.js"')).toEqual([
      "/_next/static/chunks/a.js",
      "/_next/static/chunks/b~1.js",
    ]);
    expect(referencesIn("@font-face{src:url(../media/f-s.p.1.woff2)}")).toEqual(["/_next/static/media/f-s.p.1.woff2"]);
  });

  it("reconnaît les fichiers que l'hébergeur range à part, sous « immutable »", () => {
    expect(referencesIn('<script src="/_next/static/immutable/chunks/a.js">')).toEqual([
      "/_next/static/immutable/chunks/a.js",
    ]);
    // Une police nommée par une feuille de style se trouve à côté d'elle, pas ailleurs.
    expect(
      referencesIn("src:url(../media/f-s.p.1.woff2)", "/_next/static/immutable/chunks/b.css"),
    ).toEqual(["/_next/static/immutable/media/f-s.p.1.woff2"]);
  });

  it("suit les références de proche en proche, sans boucle, et ignore les absents", () => {
    const files: Record<string, string> = {
      "/_next/static/chunks/a.js": '"static/chunks/b.js"',
      "/_next/static/chunks/b.js": '"static/chunks/a.js" "static/chunks/absent.js"',
    };

    expect(collectAssets(['"static/chunks/a.js"'], (url: string) => files[url] ?? null)).toEqual(Object.keys(files));
  });

  it("ne prend des polices que celles que la page précharge", () => {
    expect(isNeededOffline("/_next/static/media/latin-s.p.a.woff2")).toBe(true);
    expect(isNeededOffline("/_next/static/media/devanagari-s.a.woff2")).toBe(false);
    expect(isNeededOffline("/_next/static/chunks/a.js")).toBe(true);
  });
});

describe("liste installée d'avance", () => {
  let root = "";
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  function write(path: string, content: string) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }

  function project() {
    root = mkdtempSync(join(tmpdir(), "ptm-sw-"));
    for (const { file } of offlinePages) write(`.next/server/app/${file}`, `<script src="/_next/static/chunks/a.js">${file}`);
    for (const url of publicAssets) write(`public${url}`, url);
    write(".next/static/chunks/a.js", 'load("static/chunks/lazy.js")');
    write(".next/static/chunks/lazy.js", "formulaire");
    write(".next/static/chunks/autre-page.js", "jamais demandé");
  }

  it("contient les pages hors ligne, les fichiers publics et ce qu'ils demandent, rien d'autre", () => {
    project();

    const entries = precacheEntries(root);

    expect(entries.map((entry) => entry.url)).toEqual([
      ...offlinePages.map((page) => page.url),
      ...publicAssets,
      "/_next/static/chunks/a.js",
      "/_next/static/chunks/lazy.js",
    ]);
    // Une révision pour ce qui garde son nom d'un build à l'autre.
    expect(entries[0]!.revision).toMatch(/^[0-9a-f]{16}$/);
    expect(entries.at(-1)!.revision).toBeNull();
  });

  it("trouve les pages là où l'hébergeur les prépare, avec leurs fichiers", () => {
    project();
    rmSync(join(root, ".next/server/app"), { recursive: true });
    rmSync(join(root, ".next/static"), { recursive: true });
    offlinePages.forEach(({ file }, index) => {
      write(
        `.next/server/route-cache/APP_PAGE/empreinte-${index % 2}/$/${file}`,
        '<link href="/_next/static/immutable/chunks/style.css">' +
          '<script src="/_next/static/immutable/chunks/a.js">',
      );
    });
    write(".next/static/immutable/chunks/a.js", "formulaire");
    write(".next/static/immutable/chunks/style.css", "src:url(../media/f-s.p.1.woff2)");
    write(".next/static/immutable/media/f-s.p.1.woff2", "police");

    expect(precacheEntries(root).map((entry) => entry.url)).toEqual([
      ...offlinePages.map((page) => page.url),
      ...publicAssets,
      "/_next/static/immutable/chunks/a.js",
      "/_next/static/immutable/chunks/style.css",
      "/_next/static/immutable/media/f-s.p.1.woff2",
    ]);
  });

  it("refuse d'installer des pages sans leurs scripts", () => {
    project();
    rmSync(join(root, ".next/static"), { recursive: true });

    expect(() => precacheEntries(root)).toThrow("aucun script");
  });

  it("refuse un build où une page hors ligne n'est pas préparée à l'avance", () => {
    project();
    rmSync(join(root, ".next/server/app", offlinePages[0]!.file));

    expect(() => precacheEntries(root)).toThrow("/fr/hors-ligne");
  });

  it("vise les adresses localisées des deux pages", () => {
    expect(offlinePages.map((page) => page.url)).toEqual(
      (["/hors-ligne", "/hors-ligne/planter"] as const).flatMap((path) =>
        locales.map((locale) => localizedPath(path, locale)),
      ),
    );
  });
});

describe.each([
  ["fr", "manifest.json"],
  ["en", "manifest.en.json"],
] as const)("manifeste %s", (locale, file) => {
  const manifest = JSON.parse(readFileSync(join("public", file), "utf8"));

  it("a tout ce qu'il faut pour installer l'application", () => {
    expect(manifest).toMatchObject({
      name: "PlanteleMonde",
      short_name: "PlanteleMonde",
      lang: locale,
      id: "/",
      scope: "/",
      start_url: `/${locale}`,
      display: "standalone",
      theme_color: colors.primary,
      background_color: colors.background,
    });
    expect(manifest.description.length).toBeGreaterThan(20);
  });

  it("a des icônes 192 et 512, dont une « maskable », à la taille annoncée", () => {
    const icons = manifest.icons as { src: string; sizes: string; purpose: string }[];

    expect(icons.map((icon) => `${icon.sizes} ${icon.purpose}`)).toEqual([
      "192x192 any",
      "512x512 any",
      "512x512 maskable",
    ]);
    for (const icon of icons) {
      // En-tête PNG : la largeur et la hauteur sont aux octets 16 à 23.
      const png = readFileSync(join("public", icon.src));
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes);
    }
  });

  it("a des raccourcis vers « Planter » et la carte, dans sa langue", () => {
    expect((manifest.shortcuts as { url: string }[]).map((shortcut) => shortcut.url)).toEqual([
      localizedPath("/planter", locale),
      localizedPath("/carte", locale),
    ]);
  });
});

describe("en-têtes du Service Worker", () => {
  it("ne lui laissent aller chercher que ce site, le stockage et la carte", () => {
    expect(serviceWorkerCsp("https://base.supabase.co")).toBe(
      "default-src 'none'; script-src 'self'; connect-src 'self' https://base.supabase.co " +
        "https://tile.openstreetmap.org https://*.tile.openstreetmap.org; frame-ancestors 'none'",
    );
  });

  it("le font revalider à chaque fois, et la CSP des pages permet le worker et le manifeste", async () => {
    const worker = headerRules().find((rule) => rule.source === "/sw.js")!;

    expect(worker.headers).toContainEqual({ key: "Cache-Control", value: "no-cache" });
    const csp = contentSecurityPolicy({});
    expect(csp).toContain("worker-src 'self'");
    expect(csp).toContain("manifest-src 'self'");
  });
});
