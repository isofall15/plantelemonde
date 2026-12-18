import { defineConfig } from "@playwright/test";

import base from "./playwright.config";

const port = 3200;
const baseURL = `http://localhost:${port}`;
const server = base.webServer as { env: Record<string, string> };

// Les mesures de temps demandent une machine calme : un seul test à la fois, sur un build qui
// contient le jeu de démonstration.
export default defineConfig({
  testDir: "tests/performance",
  globalTeardown: "./tests/performance/teardown.ts",
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: "list",
  use: { baseURL, serviceWorkers: "block", launchOptions: base.use?.launchOptions },
  webServer: {
    command: `node scripts/perf/seed.mjs && npm run build && npm run start -- --port ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 240_000,
    env: { ...server.env, NEXT_PUBLIC_SITE_URL: baseURL },
  },
});
