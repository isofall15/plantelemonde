import { defineConfig } from "@playwright/test";

import base from "./playwright.config";

// Tests de l'écriture de droite à gauche (`npm run test:e2e:rtl`).
// L'arabe n'est pas validé : il n'est activé que dans le build lancé ici.
const port = 3101;
const baseURL = `http://localhost:${port}`;

const server = base.webServer;
if (!server || Array.isArray(server)) throw new Error("playwright.config.ts doit déclarer un seul webServer.");

export default defineConfig({
  ...base,
  testDir: "tests/e2e/rtl",
  testIgnore: [],
  use: { ...base.use, baseURL },
  webServer: {
    ...server,
    command: `npm run build && npm run start -- --port ${port}`,
    url: baseURL,
    env: {
      ...server.env,
      NEXT_PUBLIC_SITE_URL: baseURL,
      NEXT_PUBLIC_I18N_PREVIEW_AR: "1",
    },
  },
});
