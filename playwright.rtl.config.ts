import { defineConfig } from "@playwright/test";

import base, { appServer, screens } from "./playwright.config";

// Tests de l'écriture de droite à gauche (`npm run test:e2e:rtl`).
// es, pt et ar sont des brouillons non relus : ils ne sont activés que dans le build lancé ici.
const port = 3101;
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  ...base,
  testDir: "tests/e2e/rtl",
  testIgnore: [],
  // Les tailles seules : les exclusions de la suite principale écarteraient ces essais.
  projects: screens,
  use: { ...base.use, baseURL },
  webServer: {
    ...appServer,
    command: `npm run build && npm run start -- --port ${port}`,
    url: baseURL,
    env: {
      ...appServer.env,
      NEXT_PUBLIC_SITE_URL: baseURL,
      NEXT_PUBLIC_I18N_PREVIEW_DRAFTS: "1",
    },
  },
});
