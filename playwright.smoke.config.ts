// Suite de fumée : contre un site DÉJÀ en ligne (préproduction ou production), sans build ni
// serveur. Voir docs/RELEASE_CHECKLIST.md.
import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.SMOKE_BASE_URL;
if (!baseURL) throw new Error("SMOKE_BASE_URL manquante : l'adresse du site à vérifier, par exemple https://…vercel.app");

export default defineConfig({
  testDir: "tests/smoke",
  workers: 1,
  retries: 1,
  timeout: 90_000,
  reporter: "list",
  use: {
    ...devices["Pixel 5"],
    baseURL,
    trace: "retain-on-failure",
    serviceWorkers: "block",
  },
});
