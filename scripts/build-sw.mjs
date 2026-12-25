// Construit public/sw.js après `next build` (voir docs/DECISIONS.md).
//
// Sur une connexion faible, on n'installe que le nécessaire : les pages « hors ligne » et le
// formulaire, avec les fichiers dont ils ont besoin, de proche en proche. Le reste du site entre
// dans le cache au fil des visites.
//
// Usage : node scripts/build-sw.mjs [--root <dossier du projet>]
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { builtLocales, readLocales } from "./locales.mjs";

// Les adresses anglaises de routing.ts ; les autres langues gardent le nom du dossier.
const englishPaths = { "/hors-ligne": "/offline", "/hors-ligne/planter": "/offline/plant" };

/** Pages publiques et sans aucune donnée, prêtes dès l'installation. `file` : le HTML du build. */
export const offlinePagesFor = (locales) =>
  Object.entries(englishPaths).flatMap(([path, english]) =>
    locales.map((locale) => ({
      url: `/${locale}${locale === "en" ? english : path}`,
      file: `${locale}${path}.html`,
    })),
  );

export const offlinePages = offlinePagesFor(readLocales().served);

/** Le manifeste d'installation d'une langue. */
const manifestOf = (locale) => (locale === "fr" ? "/manifest.json" : `/manifest.${locale}.json`);

export const publicAssets = [
  ...readLocales().served.map(manifestOf),
  "/icons/icon-192.png",
  "/logos/globe-96.webp",
  "/logos/globe-160.webp",
  "/logos/globe-240.webp",
  // Les décors de fond, demandés par la feuille de style.
  "/images/decor/paysage.svg",
];

// « immutable/ » : la disposition demandée par l'hébergeur (Vercel).
const REFERENCE = /static\/(?:immutable\/)?(?:chunks|media)\/[\w.~-]+\.(?:js|css|woff2|webp|svg)/g;
// Une feuille de style nomme ses polices par un chemin relatif.
const CSS_MEDIA = /url\(\s*["']?\.\.\/media\/([\w.~-]+)["']?\s*\)/g;

/** Les fichiers de `/_next/static` nommés dans un texte. `from` : l'adresse de ce texte. */
export function referencesIn(text, from = "/_next/static/chunks/") {
  const found = new Set([...text.matchAll(REFERENCE)].map(([path]) => `/_next/${path}`));
  for (const [, name] of text.matchAll(CSS_MEDIA)) found.add(new URL(`../media/${name}`, `file://${from}`).pathname);
  return [...found];
}

/** Tout ce que ces textes demandent, directement ou par un autre fichier. `read` rend `null` si absent. */
export function collectAssets(texts, read) {
  const assets = new Set();
  const queue = texts.flatMap((text) => referencesIn(text));
  while (queue.length > 0) {
    const url = queue.pop();
    if (assets.has(url)) continue;
    const content = read(url);
    if (content === null) continue;
    assets.add(url);
    if (/\.(?:js|css)$/.test(url)) queue.push(...referencesIn(content, url));
  }
  return [...assets].sort();
}

/**
 * Des polices, seules celles que la page précharge (`.p.` dans leur nom) : les autres couvrent des
 * écritures absentes du site, que le navigateur ne demanderait jamais.
 */
export const isNeededOffline = (url) => !url.endsWith(".woff2") || url.includes("-s.p.");

const revisionOf = (content) => createHash("sha256").update(content).digest("hex").slice(0, 16);

/**
 * Le HTML préparé par le build. Chez l'hébergeur, Next.js ne le range pas dans `server/app` mais
 * dans `server/route-cache/APP_PAGE/<empreinte de la route>/$/`.
 */
function pageFile(root, file) {
  const server = join(root, ".next", "server");
  const routes = join(server, "route-cache", "APP_PAGE");
  const owners = existsSync(routes) ? readdirSync(routes) : [];
  return [join(server, "app", file), ...owners.map((owner) => join(routes, owner, "$", file))].find(existsSync);
}

export function precacheEntries(root) {
  const pages = offlinePagesFor(builtLocales());
  const html = pages.map(({ file, url }) => {
    const path = pageFile(root, file);
    if (!path) throw new Error(`${url} n'est pas préparée à l'avance (${file} absent du build)`);
    return readFileSync(path, "utf8");
  });
  const readAsset = (url) => {
    const path = join(root, ".next", url.slice("/_next/".length));
    return existsSync(path) ? readFileSync(path, "utf8") : null;
  };

  const assets = collectAssets(html, readAsset).filter(isNeededOffline);
  // Sans eux, les pages hors ligne s'ouvriraient vides : mieux vaut arrêter la construction.
  if (!assets.some((url) => url.endsWith(".js"))) throw new Error("aucun script trouvé pour les pages hors ligne");

  return [
    ...pages.map(({ url }, index) => ({ url, revision: revisionOf(html[index]) })),
    ...publicAssets.map((url) => ({ url, revision: revisionOf(readFileSync(join(root, "public", url))) })),
    // Leur nom change avec leur contenu : pas besoin de révision.
    ...assets.map((url) => ({ url, revision: null })),
  ];
}

async function main() {
  const option = process.argv.indexOf("--root");
  const root = resolve(option > 0 ? process.argv[option + 1] : join(fileURLToPath(import.meta.url), "..", ".."));
  const { default: nextEnv } = await import("@next/env");
  nextEnv.loadEnvConfig(root);
  const { build } = await import("esbuild");

  const entries = precacheEntries(root);
  const env = (name) => JSON.stringify(process.env[name] ?? "");
  await build({
    absWorkingDir: root,
    entryPoints: ["src/app/sw.ts"],
    outfile: "public/sw.js",
    bundle: true,
    minify: true,
    format: "iife",
    target: "es2020",
    legalComments: "none",
    logLevel: "warning",
    define: {
      "self.__SW_MANIFEST": JSON.stringify(entries),
      "process.env.NODE_ENV": '"production"',
      "process.env.NEXT_PUBLIC_SUPABASE_URL": env("NEXT_PUBLIC_SUPABASE_URL"),
      "process.env.NEXT_PUBLIC_I18N_PREVIEW_DRAFTS": env("NEXT_PUBLIC_I18N_PREVIEW_DRAFTS"),
    },
  });
  const size = readFileSync(join(root, "public", "sw.js")).byteLength;
  console.log(`Service Worker : ${entries.length} fichiers installés d'avance, sw.js ${Math.round(size / 1024)} Ko`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
