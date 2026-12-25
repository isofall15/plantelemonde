import { defineConfig } from "@playwright/test";

import base, { appServer } from "./playwright.config";
import { localSupabase } from "./tests/e2e/helpers/session";

const port = 3200;
const baseURL = `http://localhost:${port}`;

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
    // L'adresse de la base locale sert au ménage des données de démonstration.
    env: { ...appServer.env, NEXT_PUBLIC_SITE_URL: baseURL, SUPABASE_DB_URL: localSupabase()?.dbUrl ?? "" },
  },
});
