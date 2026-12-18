// `npm run test:lighthouse` : jeu de démonstration, build, Lighthouse CI (lighthouserc.cjs), puis
// retrait des données. Demande le Supabase local.
import { execFileSync, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";

import { chromium } from "@playwright/test";

import { localEnv } from "./local-env.mjs";

/**
 * Le Chromium de Playwright quand il démarre : le même partout. Sur certains postes Windows son
 * installation complète ne se lance pas ; Lighthouse cherche alors le Chrome installé.
 */
function playwrightChrome() {
  const path = chromium.executablePath();
  const probe = spawnSync(path, ["--headless=new", "--disable-gpu", "--dump-dom", "about:blank"], { timeout: 30_000 });
  return probe.status === 0 ? path : undefined;
}

const env = { ...process.env, ...localEnv("http://localhost:3300") };
const chrome = process.env.CHROME_PATH ?? playwrightChrome();
if (chrome) env.CHROME_PATH = chrome;
// Un processus par étape : après les minutes du build, une connexion gardée ouverte vers la base
// aurait été fermée par le serveur.
const node = (...args) => execFileSync(process.execPath, args, { env, stdio: "inherit" });

node("scripts/perf/seed.mjs");
try {
  rmSync(".next/cache/fetch-cache", { recursive: true, force: true });
  node("node_modules/next/dist/bin/next", "build");
  node("scripts/build-sw.mjs");
  node("node_modules/@lhci/cli/src/cli.js", "autorun");
} finally {
  node("scripts/perf/seed.mjs", "--clean");
}
