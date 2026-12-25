// Les variables d'un build de mesure : le Supabase local et les clés de test publiques. Les clés
// locales sont lues auprès de la CLI et passées en variables d'environnement, sans être affichées.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

export function localEnv(siteUrl) {
  const cli = createRequire(import.meta.url).resolve("supabase/dist/supabase.js");
  const output = execFileSync(process.execPath, [cli, "status", "--output", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const status = JSON.parse(output.slice(output.indexOf("{"), output.lastIndexOf("}") + 1));
  if (!status.API_URL || !["127.0.0.1", "localhost"].includes(new URL(status.API_URL).hostname)) {
    throw new Error("Mesures : le Supabase local est requis (npm run db:start)");
  }
  return {
    NEXT_TELEMETRY_DISABLED: "1",
    NEXT_PUBLIC_I18N_PREVIEW_DRAFTS: "",
    NEXT_PUBLIC_SITE_URL: siteUrl,
    NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: status.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
    // Pour le ménage des données de démonstration (scripts/perf/seed.mjs).
    SUPABASE_DB_URL: status.DB_URL,
    IP_HASH_SALT: "sel-des-mesures-de-performance",
    // Clés de test publiées par Cloudflare (les mêmes que dans playwright.config.ts).
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
    TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
  };
}
