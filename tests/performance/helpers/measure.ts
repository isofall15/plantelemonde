// Mesure d'une page comme la vit un téléphone modeste sur un réseau faible, à la première visite :
// cache vide, sans Service Worker.
import { devices, type Browser, type Cookie, type Page } from "@playwright/test";

import { waitForQuiet } from "./quiet";

export type Profile = { name: string; latencyMs: number; bytesPerSecond: number; cpuSlowdown: number };

/** « 3G lente » : 400 kbit/s, 400 ms d'aller-retour, processeur quatre fois plus lent. */
export const slow3g: Profile = { name: "3G lente", latencyMs: 400, bytesPerSecond: 50_000, cpuSlowdown: 4 };

export type Weight = "document" | "script" | "stylesheet" | "image" | "font" | "other";

export type Measure = {
  path: string;
  requests: number;
  /** Octets reçus sur le réseau (compressés), par type. */
  bytes: Record<Weight, number>;
  total: number;
  fcpMs: number;
  lcpMs: number;
  cls: number;
  loadMs: number;
  /** Quand la page est devenue utilisable, d'après `ready` (0 sans lui). */
  readyMs: number;
  /** Adresses demandées, pour chercher ce qui n'aurait pas dû l'être. */
  urls: string[];
  /** Vide, sauf si le réseau ne s'est jamais tu : les dernières adresses demandées. */
  neverQuiet: string[];
};

const weightOf = (type: string): Weight => {
  const known: Record<string, Weight> = {
    Document: "document",
    Script: "script",
    Stylesheet: "stylesheet",
    Image: "image",
    Font: "font",
  };
  return known[type] ?? "other";
};

export async function measurePage(
  browser: Browser,
  baseURL: string,
  path: string,
  {
    profile = slow3g,
    cookies = [] as Cookie[],
    saveData = false,
    ready,
    requireQuiet = true,
  }: {
    profile?: Profile;
    cookies?: Cookie[];
    saveData?: boolean;
    ready?: (page: Page) => Promise<unknown>;
    /** Faux pour un relevé : une page qui ne se tait jamais est signalée au lieu d'échouer. */
    requireQuiet?: boolean;
  } = {},
): Promise<Measure> {
  const context = await browser.newContext({
    ...devices["Pixel 5"],
    viewport: { width: 375, height: 812 },
    baseURL,
    serviceWorkers: "block",
  });
  try {
    if (cookies.length > 0) await context.addCookies(cookies);
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: profile.latencyMs,
      downloadThroughput: profile.bytesPerSecond,
      uploadThroughput: profile.bytesPerSecond,
    });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.cpuSlowdown });

    const types = new Map<string, Weight>();
    const urls: string[] = [];
    const bytes: Record<Weight, number> = { document: 0, script: 0, stylesheet: 0, image: 0, font: 0, other: 0 };
    let requests = 0;
    cdp.on("Network.requestWillBeSent", ({ requestId, request, type }) => {
      if (request.url.startsWith("data:") || request.url.startsWith("blob:")) return;
      requests += 1;
      urls.push(request.url);
      types.set(requestId, weightOf(type ?? "Other"));
    });
    cdp.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => {
      const type = types.get(requestId);
      if (type) bytes[type] += encodedDataLength;
    });

    await page.addInitScript((enabled) => {
      if (enabled) Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true });
      const vitals = { fcp: 0, lcp: 0, cls: 0 };
      Object.assign(window, { __vitals: vitals });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) if (entry.name === "first-contentful-paint") vitals.fcp = entry.startTime;
      }).observe({ type: "paint", buffered: true });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) vitals.lcp = entry.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
          if (!entry.hadRecentInput) vitals.cls += entry.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    }, saveData);

    await page.goto(path, { waitUntil: "commit", timeout: 90_000 });
    let readyMs = 0;
    if (ready) {
      await ready(page);
      readyMs = Math.round(await page.evaluate(() => performance.now()));
    }
    await page.waitForLoadState("load", { timeout: 90_000 });
    // Ce que la page demande encore après son chargement compte aussi.
    const quiet = await waitForQuiet(page, { required: requireQuiet, timeoutMs: requireQuiet ? 90_000 : 30_000 });
    // Sans les paramètres : ils peuvent porter des jetons.
    const neverQuiet = quiet ? [] : [...new Set(urls.slice(-20).map((url) => url.split("?")[0]!))];
    const vitals = await page.evaluate(() => {
      const [navigation] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
      const seen = (window as unknown as { __vitals: { fcp: number; lcp: number; cls: number } }).__vitals;
      return { ...seen, load: navigation?.loadEventEnd ?? 0 };
    });

    return {
      path,
      requests,
      bytes,
      total: Object.values(bytes).reduce((sum, value) => sum + value, 0),
      fcpMs: Math.round(vitals.fcp),
      lcpMs: Math.round(vitals.lcp),
      cls: Math.round(vitals.cls * 1000) / 1000,
      loadMs: Math.round(vitals.load),
      readyMs,
      urls,
      neverQuiet,
    };
  } finally {
    await context.close();
  }
}

const kilobytes = (value: number) => (value / 1024).toFixed(0);
const seconds = (value: number) => (value / 1000).toFixed(1);

/** Le tableau Markdown des mesures, repris dans docs/PERFORMANCE.md. */
export function table(measures: Measure[]): string {
  return [
    "| Page | Requêtes | Total (Ko) | JS | CSS | Images | Polices | HTML | 1er affichage (s) | LCP (s) | CLS | Chargée (s) |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...measures.map(
      ({ path, requests, total, bytes, fcpMs, lcpMs, cls, loadMs }) =>
        `| ${path} | ${requests} | ${kilobytes(total)} | ${kilobytes(bytes.script)} | ${kilobytes(bytes.stylesheet)} | ` +
        `${kilobytes(bytes.image)} | ${kilobytes(bytes.font)} | ${kilobytes(bytes.document)} | ${seconds(fcpMs)} | ` +
        `${seconds(lcpMs)} | ${cls} | ${seconds(loadMs)} |`,
    ),
  ].join("\n");
}
