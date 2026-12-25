import { defineConfig, devices } from "@playwright/test";

import { localSupabase } from "./tests/e2e/helpers/session";

const port = 3100;
const baseURL = `http://localhost:${port}`;

// Un faux SasPay pour les dons : aucun essai n'appelle le prestataire réel.
const saspay = { port: 3199, key: "sk_test_essais_navigateur", secret: "secret-des-essais-navigateur" };

// Avec le Supabase local, le serveur testé vérifie de vraies sessions. Sans lui, les valeurs
// factices suffisent aux pages publiques.
const supabase = localSupabase();

/**
 * Le serveur de l'application testée. Les mesures de performance et les essais de droite à
 * gauche le reprennent : playwright.performance.config.ts et playwright.rtl.config.ts.
 */
export const appServer = {
  // Les tests tournent sur le build de production, toujours reconstruit.
  command: `npm run build && npm run start -- --port ${port}`,
  url: baseURL,
  reuseExistingServer: false,
  timeout: 180_000,
  // Valeurs de test uniquement : le Supabase local, ou de quoi passer la validation au démarrage.
  env: {
    NEXT_TELEMETRY_DISABLED: "1",
    // La page /styleguide est absente d'un build de production sans ce drapeau.
    STYLEGUIDE_ENABLED: "1",
    // Fixé, pour tester les langues réellement servies en production, sans l'arabe.
    NEXT_PUBLIC_I18N_PREVIEW_DRAFTS: "",
    NEXT_PUBLIC_SITE_URL: baseURL,
    // Port du Supabase local de ce projet (supabase/config.toml).
    NEXT_PUBLIC_SUPABASE_URL: supabase?.url ?? "http://127.0.0.1:57321",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: supabase?.anonKey ?? "e2e-placeholder",
    SUPABASE_SERVICE_ROLE_KEY: supabase?.serviceRoleKey ?? "e2e-placeholder",
    IP_HASH_SALT: "sel-des-tests-end-to-end",
    // Clés de test publiées par Cloudflare : elles acceptent toujours le jeton factice.
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
    TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
    // Le serveur lit l'adresse du client comme derrière Vercel : chaque test d'authentification
    // se donne la sienne, et ne partage pas les limites de débit des autres.
    VERCEL: "1",
    SASPAY_SECRET_KEY: saspay.key,
    SASPAY_WEBHOOK_SECRET: saspay.secret,
    SASPAY_API_URL: `http://127.0.0.1:${saspay.port}/api/v1`,
    // Le secret que présente la tâche planifiée (tests/e2e/shops.spec.ts).
    CRON_SECRET: "secret-de-tache-des-essais-navigateur",
  },
};

// Essais qui publient sur les pages publiques (articles, boutiques) : ils ne passent qu'après les autres.
const contentAdmin = ["**/admin-content.spec.ts", "**/accessibility.spec.ts"];

/** Les trois tailles d'écran, que les essais de droite à gauche reprennent sans les exclusions. */
export const screens = [
  { name: "mobile", use: { ...devices["Pixel 5"], viewport: { width: 375, height: 812 } } },
  { name: "tablet", use: { ...devices["Desktop Chrome"], viewport: { width: 768, height: 1024 }, hasTouch: true } },
  { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
];

export default defineConfig({
  testDir: "tests/e2e",
  // Les tests RTL demandent un autre build : voir playwright.rtl.config.ts.
  testIgnore: "**/rtl/**",
  // Références visuelles : une par taille d'écran, produites sous Linux uniquement.
  snapshotPathTemplate: "{testDir}/__screenshots__/{projectName}/{arg}{ext}",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
    // Sans Service Worker sauf là où on le teste (pwa.spec.ts) : il répondrait à la place du réseau
    // que les autres tests interceptent.
    serviceWorkers: "block",
    // Aucun test ne sollicite les serveurs de tuiles d'OpenStreetMap. Ceux qui ont besoin d'un fond
    // de carte le servent eux-mêmes (tests/e2e/helpers/map.ts).
    launchOptions: { args: ["--host-resolver-rules=MAP tile.openstreetmap.org ~NOTFOUND"] },
  },
  projects: [
    ...screens.map((project) => ({ ...project, testIgnore: ["**/rtl/**", ...contentAdmin] })),
    // Ce que l'administration publie ou retire se voit sur les pages publiques : ces essais passent
    // après tous les autres, pour ne rien changer sous leurs yeux.
    {
      name: "contenus",
      testMatch: contentAdmin,
      dependencies: ["mobile", "tablet", "desktop"],
      use: { ...devices["Pixel 5"], viewport: { width: 375, height: 812 } },
    },
  ],
  webServer: [
    {
      command: "node tests/helpers/fake-saspay.ts",
      url: `http://127.0.0.1:${saspay.port}/pay/pret`,
      reuseExistingServer: false,
      env: {
        FAKE_SASPAY_PORT: String(saspay.port),
        FAKE_SASPAY_KEY: saspay.key,
        FAKE_SASPAY_WEBHOOK_SECRET: saspay.secret,
        FAKE_SASPAY_WEBHOOK_URL: `${baseURL}/api/webhooks/saspay`,
      },
    },
    appServer,
  ],
});
