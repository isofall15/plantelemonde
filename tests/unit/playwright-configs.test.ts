// @vitest-environment node
// Les mesures de performance et les essais de droite à gauche partent de la configuration
// principale : ils doivent en recevoir les réglages du serveur testé, sans quoi ils ne démarrent
// qu'en CI, et y échouent.
import { beforeAll, describe, expect, it, vi } from "vitest";

const supabase = {
  url: "http://127.0.0.1:57321",
  dbUrl: "postgresql://postgres@127.0.0.1:57322/postgres",
  anonKey: "cle-publique-locale",
  serviceRoleKey: "cle-de-service-locale",
};

beforeAll(() => {
  // Évite d'interroger la CLI Supabase : la configuration lit ce résultat déjà prêt.
  vi.stubEnv("E2E_SUPABASE", JSON.stringify(supabase));
});

describe.each([
  ["playwright.performance.config", () => import("../../playwright.performance.config")],
  ["playwright.rtl.config", () => import("../../playwright.rtl.config")],
])("%s", (_name, load) => {
  it("lance un seul serveur, relié au Supabase local et servi à sa propre adresse", async () => {
    const { default: config } = await load();
    const server = config.webServer;

    expect(Array.isArray(server)).toBe(false);
    expect(server).toMatchObject({
      env: {
        NEXT_PUBLIC_SUPABASE_URL: supabase.url,
        SUPABASE_SERVICE_ROLE_KEY: supabase.serviceRoleKey,
        NEXT_PUBLIC_SITE_URL: (server as { url: string }).url,
      },
    });
  });
});
