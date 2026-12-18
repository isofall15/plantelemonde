// @vitest-environment node
// Le contrôle du poids des pages : ce qu'il compte, et ce qu'il refuse.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";

import { performanceBudget } from "@/constants/performance-budget";
import {
  BUDGET_BYTES,
  checkBundle,
  mapLibraryBytes,
  measureAssets,
  measurePages,
  pageFonts,
  pagesWithAdmin,
  pageScripts,
  pageStyles,
  pagesWithLeaflet,
  readBuild,
} from "../../scripts/check-bundle.mjs";

const manifest = { rootMainFiles: ["static/chunks/react.js"], polyfillFiles: ["static/chunks/polyfill.js"] };
const script = (name: string, attributes = "async") => `<script src="/_next/static/chunks/${name}.js" ${attributes}></script>`;

describe("scripts d'une page", () => {
  it("relève les fichiers que la page demande", () => {
    expect(pageScripts(script("a") + script("b"))).toEqual(["static/chunks/a.js", "static/chunks/b.js"]);
  });

  it("compte une seule fois un fichier cité deux fois", () => {
    expect(pageScripts(script("a") + script("a"))).toEqual(["static/chunks/a.js"]);
  });

  it.each(['noModule=""', "nomodule"])("ignore ceux qu'un navigateur moderne ne charge pas (%s)", (attribute) => {
    expect(pageScripts(script("vieux", attribute))).toEqual([]);
  });

  it("ignore les scripts écrits dans la page, et ceux d'ailleurs", () => {
    expect(pageScripts('<script>self.x = 1</script><script src="https://exemple.test/a.js"></script>')).toEqual([]);
  });
});

describe("Leaflet", () => {
  const style = (name: string) => `<link rel="stylesheet" href="/_next/static/chunks/${name}.css" data-precedence="next"/>`;
  const files: Record<string, string> = {
    "static/chunks/app.js": "console.log('page')",
    "static/chunks/carte.js": 'el.className="leaflet-tile-container leaflet-zoom-animated"',
    "static/chunks/site.css": ".text-body{font-size:1rem}",
    "static/chunks/carte.css": ".leaflet-pane{position:absolute}",
  };
  const found = (html: string) => pagesWithLeaflet([{ name: "/fr", html }], (file: string) => files[file]!);

  it("relève les feuilles de style que la page demande, et elles seules", () => {
    expect(pageStyles(style("site") + '<link rel="preload" href="/_next/static/chunks/carte.css"/>' + script("app"))).toEqual([
      "static/chunks/site.css",
    ]);
  });

  it("une page sans carte n'est pas signalée", () => {
    expect(found(script("app") + style("site"))).toEqual([]);
  });

  it.each([
    ["son code", script("carte")],
    ["sa feuille de style", script("app") + style("carte")],
  ])("une page qui demande %s d'emblée est signalée", (_what, html) => {
    expect(found(html)).toEqual(["/fr"]);
  });

  it("fait échouer le contrôle, en nommant la page", () => {
    expect(checkBundle([{ name: "/fr", bytes: 10 }], [], ["/fr"])).toEqual([expect.stringMatching(/\/fr : Leaflet/)]);
  });
});

describe("mesure", () => {
  const sizes: Record<string, number> = { "static/chunks/app.js": 30, "static/chunks/page.js": 12 };

  it("additionne ce que la page ajoute au socle React et Next.js", () => {
    const html = script("react") + script("polyfill") + script("app") + script("page");

    expect(measurePages([{ name: "/fr", html }], manifest, (file: string) => sizes[file]!)).toEqual([{ name: "/fr", bytes: 42 }]);
  });
});

describe("contrôles", () => {
  const light = [{ name: "/fr/statistiques", bytes: 41_000 }];

  it("accepte une page sous le budget, sans bibliothèque de graphiques", () => {
    expect(checkBundle(light, ["next", "react", "zod"])).toEqual([]);
  });

  it("accepte une page exactement au budget", () => {
    expect(checkBundle([{ name: "/fr", bytes: BUDGET_BYTES }], [])).toEqual([]);
  });

  it("refuse une page qui le dépasse, en la nommant", () => {
    expect(checkBundle([...light, { name: "/en/about", bytes: BUDGET_BYTES + 1 }], [])).toEqual([
      expect.stringContaining("/en/about"),
    ]);
  });

  it("refuse de conclure sans aucune page mesurée", () => {
    expect(checkBundle([], [])).toEqual([expect.stringContaining("npm run build")]);
  });

  it.each(["recharts", "chart.js", "react-chartjs-2", "d3", "d3-scale", "echarts", "@nivo/bar", "@visx/shape", "@mui/x-charts", "apexcharts", "highcharts", "plotly.js"])(
    "refuse %s",
    (name) => {
      expect(checkBundle(light, [name])).toEqual([expect.stringContaining(name)]);
    },
  );
});

describe("styles, polices, carte et administration", () => {
  const preload = (name: string) => `<link rel="preload" href="/_next/static/media/${name}.woff2" as="font"/>`;
  const style = (name: string) => `<link rel="stylesheet" href="/_next/static/chunks/${name}.css"/>`;
  const sizes: Record<string, number> = { "static/chunks/site.css": 9_000, "static/media/a.woff2": 8_000, "static/media/b.woff2": 7_000 };
  const sizeOf = (file: string) => sizes[file]!;

  it("relève les polices demandées d'avance", () => {
    expect(pageFonts(preload("a") + preload("a") + preload("b"))).toEqual(["static/media/a.woff2", "static/media/b.woff2"]);
  });

  it("pèse la feuille de style et les polices de chaque page", () => {
    const html = style("site") + preload("a") + preload("b");

    expect(measureAssets([{ name: "/fr", html }], sizeOf, sizeOf)).toEqual([
      { name: "/fr", styleBytes: 9_000, fontBytes: 15_000, fontFiles: 2 },
    ]);
  });

  it("additionne la bibliothèque de carte, code et style, et elle seule", () => {
    const files = ["static/chunks/carte.js", "static/chunks/carte.css", "static/chunks/app.js"];
    const content: Record<string, string> = {
      "static/chunks/carte.js": '"leaflet-tile-container"',
      "static/chunks/carte.css": ".leaflet-pane{}",
      "static/chunks/app.js": "page",
    };

    expect(mapLibraryBytes(files, (file: string) => content[file]!, (file: string) => (file.includes("carte") ? 100 : 1))).toBe(200);
  });

  it.each(["/api/plantations/${a}/moderation", '"data-roles":!0'])("signale une page publique qui charge du code d'administration (%s)", (code) => {
    const pages = [{ name: "/fr", html: script("app") }, { name: "/en", html: script("autre") }];
    const content: Record<string, string> = { "static/chunks/app.js": code, "static/chunks/autre.js": "page" };

    expect(pagesWithAdmin(pages, (file: string) => content[file]!)).toEqual(["/fr"]);
  });

  const page = { name: "/fr", bytes: 10, styleBytes: 1, fontBytes: 1, fontFiles: 1 };

  it.each([
    [{ ...page, styleBytes: performanceBudget.styleBytes + 1 }, /feuille de style/],
    [{ ...page, fontBytes: performanceBudget.preloadedFontBytes + 1 }, /polices/],
    [{ ...page, fontFiles: performanceBudget.preloadedFontFiles + 1 }, /polices/],
  ])("refuse %j", (measure, message) => {
    expect(checkBundle([measure], [])).toEqual([expect.stringMatching(message)]);
  });

  it("refuse une bibliothèque de carte trop lourde et du code d'administration", () => {
    const errors = checkBundle([page], [], [], { withAdmin: ["/fr"], mapBytes: performanceBudget.mapLibraryBytes + 1 });

    expect(errors).toEqual([expect.stringMatching(/administration/), expect.stringMatching(/carte/)]);
  });
});

describe("sur un build", () => {
  const folders: string[] = [];

  afterEach(() => {
    for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
  });

  function build(pages: Record<string, string>, files: Record<string, string>) {
    const root = mkdtempSync(join(tmpdir(), "poids-"));
    folders.push(root);
    const write = (path: string, content: string) => {
      mkdirSync(join(root, path, ".."), { recursive: true });
      writeFileSync(join(root, path), content);
    };
    write("package.json", JSON.stringify({ dependencies: { next: "16" } }));
    write(".next/build-manifest.json", JSON.stringify(manifest));
    for (const [path, html] of Object.entries(pages)) write(`.next/server/app/${path}`, html);
    for (const [name, code] of Object.entries(files)) write(`.next/static/chunks/${name}.js`, code);
    return root;
  }

  const run = (root: string) =>
    execFileSync(process.execPath, ["scripts/check-bundle.mjs", "--root", root], { encoding: "utf8", stdio: "pipe" });

  it("mesure les pages publiques des deux langues, compressées", () => {
    const code = "console.log('page')";
    const root = build(
      { "fr.html": script("app"), "en/about.html": script("app"), "fr/styleguide.html": script("app"), "_not-found.html": "" },
      { app: code },
    );

    const { measures, dependencies } = readBuild(root);

    const bytes = gzipSync(code).length;
    expect(measures.toSorted((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name))).toEqual([
      { name: "/en/about", bytes },
      { name: "/fr", bytes },
    ]);
    expect(dependencies).toEqual(["next"]);
  });

  it("sans build, ne mesure rien", () => {
    const root = mkdtempSync(join(tmpdir(), "poids-"));
    folders.push(root);
    writeFileSync(join(root, "package.json"), "{}");

    expect(readBuild(root)).toEqual({ measures: [], dependencies: [] });
  });

  it("annonce la page la plus lourde quand tout va bien", () => {
    const root = build({ "fr.html": script("app") }, { app: "x" });

    expect(run(root)).toContain("/fr");
  });

  it("sort en erreur quand une page dépasse le budget", () => {
    // Des octets sans motif : la compression n'en retire presque rien.
    let seed = 1;
    const noise = Array.from({ length: 400_000 }, () => {
      seed = (seed * 48_271) % 2_147_483_647;
      return String.fromCharCode(33 + (seed % 90));
    }).join("");
    const root = build({ "fr.html": script("lourd") }, { lourd: noise });

    expect(() => run(root)).toThrow(/budget/);
  });
});
