// Contrôle, sur le build de production, ce que chaque page publique demande d'emblée, d'après les
// budgets de src/constants/performance-budget.ts : JavaScript (hors socle React + Next.js,
// docs/DECISIONS.md, D-009), feuille de style et polices. La carte se charge à la demande : ni
// Leaflet ni sa feuille de style ne doivent y figurer, et leur poids a son propre budget. Aucune
// page publique ne charge de code d'administration. Refuse aussi toute bibliothèque de graphiques :
// les statistiques sont dessinées en SVG et en CSS.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

import { performanceBudget as budget } from "../src/constants/performance-budget.ts";
import { readLocales } from "./locales.mjs";

export const BUDGET_BYTES = budget.initialScriptBytes;

const chartLibraries =
  /^(?:recharts|chart\.js|react-chartjs-2|d3(?:-.+)?|echarts(?:-for-react)?|(?:react-)?apexcharts|highcharts(?:-.+)?|plotly\.js(?:-.+)?|victory(?:-.+)?|lightweight-charts|@(?:nivo|visx|amcharts|tremor)\/.+|@mui\/x-charts)$/;

// Une chaîne que seul le code de Leaflet contient, et une que seule sa feuille de style contient.
const LEAFLET_SCRIPT = "leaflet-tile-container";
const LEAFLET_STYLE = ".leaflet-pane";
// Des chaînes que seul le code d'administration contient : la route de modération, et la liste des rôles.
const ADMIN_MARKS = ["/moderation", "data-roles"];

const kilobytes = (bytes) => (bytes / 1024).toFixed(1);

/** Les fichiers JavaScript qu'un navigateur moderne charge avec cette page. */
export function pageScripts(html) {
  const files = new Set();
  for (const [, attributes] of html.matchAll(/<script\b([^>]*)>/g)) {
    if (/\bnomodule\b/i.test(attributes)) continue;
    const file = attributes.match(/\bsrc="\/_next\/(static\/[^"?]+\.js)/)?.[1];
    if (file) files.add(file);
  }
  return [...files];
}

/** Les feuilles de style que la page demande d'emblée. */
export function pageStyles(html) {
  const files = new Set();
  for (const [, attributes] of html.matchAll(/<link\b([^>]*)>/g)) {
    if (!/\brel="stylesheet"/.test(attributes)) continue;
    const file = attributes.match(/\bhref="\/_next\/(static\/[^"?]+\.css)/)?.[1];
    if (file) files.add(file);
  }
  return [...files];
}

/** Les pages qui demandent Leaflet d'emblée, avec `textOf` pour lire un fichier. */
export function pagesWithLeaflet(pages, textOf) {
  return pages
    .filter(
      ({ html }) =>
        pageScripts(html).some((file) => textOf(file).includes(LEAFLET_SCRIPT)) ||
        pageStyles(html).some((file) => textOf(file).includes(LEAFLET_STYLE)),
    )
    .map(({ name }) => name);
}

/** Les polices que la page demande d'avance. */
export function pageFonts(html) {
  return [...new Set([...html.matchAll(/<link rel="preload" href="\/_next\/(static\/[^"?]+\.woff2)/g)].map((match) => match[1]))];
}

const total = (files, sizeOf) => files.reduce((sum, file) => sum + sizeOf(file), 0);

/** Les pages qui chargent d'emblée du code d'administration. */
export function pagesWithAdmin(pages, textOf) {
  return pages
    .filter(({ html }) => pageScripts(html).some((file) => ADMIN_MARKS.some((mark) => textOf(file).includes(mark))))
    .map(({ name }) => name);
}

/** La feuille de style (compressée) et les polices (telles quelles) de chaque page. */
export function measureAssets(pages, gzipSizeOf, rawSizeOf) {
  return pages.map(({ name, html }) => ({
    name,
    styleBytes: total(pageStyles(html), gzipSizeOf),
    fontBytes: total(pageFonts(html), rawSizeOf),
    fontFiles: pageFonts(html).length,
  }));
}

/** Tout ce qui fait la carte, parmi les fichiers du build : son code et sa feuille de style. */
export function mapLibraryBytes(files, textOf, gzipSizeOf) {
  const isMap = (file) => textOf(file).includes(file.endsWith(".css") ? LEAFLET_STYLE : LEAFLET_SCRIPT);
  return total(files.filter((file) => /\.(?:js|css)$/.test(file) && isMap(file)), gzipSizeOf);
}

/** Ce que chaque page ajoute au socle, avec `sizeOf` pour peser un fichier. */
export function measurePages(pages, manifest, sizeOf) {
  const base = new Set([...manifest.rootMainFiles, ...manifest.polyfillFiles]);
  return pages.map(({ name, html }) => ({
    name,
    bytes: pageScripts(html)
      .filter((file) => !base.has(file))
      .reduce((total, file) => total + sizeOf(file), 0),
  }));
}

/**
 * Ce qui dépasse les budgets, une phrase par écart.
 * @param {{ name: string, bytes: number, styleBytes?: number, fontBytes?: number, fontFiles?: number }[]} measures
 * @param {string[]} dependencies
 * @param {string[]} [withLeaflet] pages qui demandent la carte d'emblée
 * @param {{ withAdmin?: string[], mapBytes?: number }} [extras]
 */
export function checkBundle(measures, dependencies, withLeaflet = [], { withAdmin = [], mapBytes = 0 } = {}) {
  const errors = withLeaflet.map((name) => `${name} : Leaflet est demandé d'emblée. La carte se charge à la demande`);
  errors.push(...withAdmin.map((name) => `${name} : du code d'administration est chargé par cette page publique`));
  if (mapBytes > budget.mapLibraryBytes) {
    errors.push(`bibliothèque de carte : ${kilobytes(mapBytes)} Ko gzip, pour un budget de ${kilobytes(budget.mapLibraryBytes)} Ko`);
  }
  if (measures.length === 0) errors.push("aucune page publique à mesurer : lancez d'abord npm run build");
  for (const { name, bytes, styleBytes = 0, fontBytes = 0, fontFiles = 0 } of measures) {
    if (bytes > BUDGET_BYTES) {
      errors.push(`${name} : ${kilobytes(bytes)} Ko gzip de JavaScript initial, pour un budget de ${kilobytes(BUDGET_BYTES)} Ko`);
    }
    if (styleBytes > budget.styleBytes) {
      errors.push(`${name} : feuille de style de ${kilobytes(styleBytes)} Ko gzip, pour un budget de ${kilobytes(budget.styleBytes)} Ko`);
    }
    if (fontBytes > budget.preloadedFontBytes || fontFiles > budget.preloadedFontFiles) {
      errors.push(
        `${name} : ${fontFiles} polices demandées d'avance (${kilobytes(fontBytes)} Ko), pour un budget de ` +
          `${budget.preloadedFontFiles} et ${kilobytes(budget.preloadedFontBytes)} Ko`,
      );
    }
  }
  for (const name of dependencies) {
    if (chartLibraries.test(name)) errors.push(`${name} : bibliothèque de graphiques. Les graphiques se dessinent en SVG et en CSS`);
  }
  return errors;
}

const publicPage = new RegExp(`^(?:${readLocales().served.join("|")})(?:/.*)?\\.html$`);

/** Les pages publiques que `next build` a prérendues, avec leur HTML. */
function builtPages(root) {
  const app = join(root, ".next", "server", "app");
  if (!existsSync(app)) return [];

  return (
    readdirSync(app, { recursive: true })
      .map((name) => String(name).replaceAll("\\", "/"))
      // Le styleguide n'existe pas en production.
      .filter((name) => publicPage.test(name) && !/^[a-z]{2}\/styleguide\b/.test(name))
      .map((name) => ({ name: `/${name.replace(/\.html$/, "")}`, html: readFileSync(join(app, name), "utf8") }))
  );
}

/** Les pages publiques du build qui demandent Leaflet d'emblée. */
export function readLeafletPages(root) {
  return pagesWithLeaflet(builtPages(root), (file) => readFileSync(join(root, ".next", decodeURIComponent(file)), "utf8"));
}

/** Les pages publiques prérendues par `next build`, pesées, et les dépendances déclarées. */
export function readBuild(root) {
  const { dependencies = {} } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const dist = join(root, ".next");
  const pages = builtPages(root);
  if (!existsSync(join(dist, "server", "app"))) return { measures: [], dependencies: Object.keys(dependencies) };

  const manifest = JSON.parse(readFileSync(join(dist, "build-manifest.json"), "utf8"));
  const sizes = new Map();
  const sizeOf = (file) => {
    if (!sizes.has(file)) sizes.set(file, gzipSync(readFileSync(join(dist, decodeURIComponent(file)))).length);
    return sizes.get(file);
  };
  return { measures: measurePages(pages, manifest, sizeOf), dependencies: Object.keys(dependencies) };
}

/** Ce qui se pèse en plus du JavaScript : styles et polices par page, carte et administration. */
export function readExtras(root) {
  const dist = join(root, ".next");
  const pages = builtPages(root);
  const chunks = join(dist, "static", "chunks");
  const files = existsSync(chunks) ? readdirSync(chunks).map((name) => `static/chunks/${name}`) : [];
  const pathOf = (file) => join(dist, decodeURIComponent(file));
  const textOf = (file) => readFileSync(pathOf(file), "utf8");
  const gzipSizeOf = (file) => gzipSync(readFileSync(pathOf(file))).length;
  const rawSizeOf = (file) => readFileSync(pathOf(file)).length;

  return {
    assets: measureAssets(pages, gzipSizeOf, rawSizeOf),
    extras: { withAdmin: pagesWithAdmin(pages, textOf), mapBytes: mapLibraryBytes(files, textOf, gzipSizeOf) },
  };
}

function main() {
  const flag = process.argv.indexOf("--root");
  const root = flag === -1 ? fileURLToPath(new URL("..", import.meta.url)) : resolve(process.argv[flag + 1] ?? "");

  const { measures, dependencies } = readBuild(root);
  const { assets, extras } = readExtras(root);
  const complete = measures.map((measure, index) => ({ ...measure, ...assets[index] }));
  const errors = checkBundle(complete, dependencies, readLeafletPages(root), extras);
  if (errors.length > 0) {
    console.error(`check:bundle : ${errors.length} problème(s)\n${errors.map((error) => `  - ${error}`).join("\n")}`);
    process.exit(1);
  }

  const heaviest = measures.reduce((most, page) => (page.bytes > most.bytes ? page : most));
  console.log(
    `check:bundle : ${measures.length} page(s) publique(s), la plus lourde à ${kilobytes(heaviest.bytes)} Ko gzip ` +
      `hors socle (${heaviest.name}), pour un budget de ${kilobytes(BUDGET_BYTES)} Ko. ` +
      `Carte à la demande : ${kilobytes(extras.mapBytes)} Ko sur ${kilobytes(budget.mapLibraryBytes)}.`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
