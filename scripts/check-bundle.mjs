// Contrôle, sur le build de production, le JavaScript que chaque page publique demande d'emblée :
// 100 Ko gzip au plus, hors socle React + Next.js (docs/DECISIONS.md, D-009). La carte se charge à
// la demande : ni Leaflet ni sa feuille de style ne doivent figurer dans ce qu'une page demande
// d'emblée. Refuse aussi toute bibliothèque de graphiques : les statistiques sont dessinées en SVG
// et en CSS.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

export const BUDGET_BYTES = 100 * 1024;

const chartLibraries =
  /^(?:recharts|chart\.js|react-chartjs-2|d3(?:-.+)?|echarts(?:-for-react)?|(?:react-)?apexcharts|highcharts(?:-.+)?|plotly\.js(?:-.+)?|victory(?:-.+)?|lightweight-charts|@(?:nivo|visx|amcharts|tremor)\/.+|@mui\/x-charts)$/;

// Une chaîne que seul le code de Leaflet contient, et une que seule sa feuille de style contient.
const LEAFLET_SCRIPT = "leaflet-tile-container";
const LEAFLET_STYLE = ".leaflet-pane";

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

export function checkBundle(measures, dependencies, withLeaflet = []) {
  const errors = withLeaflet.map((name) => `${name} : Leaflet est demandé d'emblée. La carte se charge à la demande`);
  if (measures.length === 0) errors.push("aucune page publique à mesurer : lancez d'abord npm run build");
  for (const { name, bytes } of measures) {
    if (bytes > BUDGET_BYTES) {
      errors.push(`${name} : ${kilobytes(bytes)} Ko gzip de JavaScript initial, pour un budget de ${kilobytes(BUDGET_BYTES)} Ko`);
    }
  }
  for (const name of dependencies) {
    if (chartLibraries.test(name)) errors.push(`${name} : bibliothèque de graphiques. Les graphiques se dessinent en SVG et en CSS`);
  }
  return errors;
}

/** Les pages publiques que `next build` a prérendues, avec leur HTML. */
function builtPages(root) {
  const app = join(root, ".next", "server", "app");
  if (!existsSync(app)) return [];

  return (
    readdirSync(app, { recursive: true })
      .map((name) => String(name).replaceAll("\\", "/"))
      // Le styleguide n'existe pas en production.
      .filter((name) => /^(?:fr|en)(?:\/.*)?\.html$/.test(name) && !/^(?:fr|en)\/styleguide\b/.test(name))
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

function main() {
  const flag = process.argv.indexOf("--root");
  const root = flag === -1 ? fileURLToPath(new URL("..", import.meta.url)) : resolve(process.argv[flag + 1] ?? "");

  const { measures, dependencies } = readBuild(root);
  const errors = checkBundle(measures, dependencies, readLeafletPages(root));
  if (errors.length > 0) {
    console.error(`check:bundle : ${errors.length} problème(s)\n${errors.map((error) => `  - ${error}`).join("\n")}`);
    process.exit(1);
  }

  const heaviest = measures.reduce((most, page) => (page.bytes > most.bytes ? page : most));
  console.log(
    `check:bundle : ${measures.length} page(s) publique(s), la plus lourde à ${kilobytes(heaviest.bytes)} Ko gzip ` +
      `hors socle (${heaviest.name}), pour un budget de ${kilobytes(BUDGET_BYTES)} Ko.`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
