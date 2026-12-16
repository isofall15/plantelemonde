import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

import type { TestProject } from "vitest/node";

import { waitForEmailTemplates } from "../../../helpers/email-templates";

export type LocalSupabase = {
  apiUrl: string;
  dbUrl: string;
  anonKey: string;
  serviceRoleKey: string;
};

declare module "vitest" {
  interface ProvidedContext {
    supabase: LocalSupabase;
  }
}

const HELP =
  "Les tests d'intégration ont besoin du Supabase local de ce projet : " +
  "démarrez Docker, puis lancez `npm run db:start` (voir docs/SUPABASE_SETUP.md).";

function readStatus(): Record<string, unknown> {
  const cli = createRequire(import.meta.url).resolve("supabase/dist/supabase.js");
  try {
    const output = execFileSync(process.execPath, [cli, "status", "--output", "json"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return JSON.parse(output.slice(output.indexOf("{"))) as Record<string, unknown>;
  } catch {
    // La sortie de la CLI contient des clés : elle n'est pas recopiée dans l'erreur.
    throw new Error(`Supabase local ne répond pas. ${HELP}`);
  }
}

export default async function setup(project: TestProject) {
  const status = readStatus();
  const read = (name: string) => {
    const value = status[name];
    if (typeof value !== "string" || value === "") {
      throw new Error(`« supabase status » ne donne pas ${name}. ${HELP}`);
    }
    return value;
  };

  const config: LocalSupabase = {
    apiUrl: read("API_URL"),
    dbUrl: read("DB_URL"),
    anonKey: read("ANON_KEY"),
    serviceRoleKey: read("SERVICE_ROLE_KEY"),
  };

  // Ces tests créent et suppriment des comptes : jamais ailleurs que sur cette machine.
  for (const url of [config.apiUrl, config.dbUrl]) {
    const { hostname } = new URL(url);
    if (!["127.0.0.1", "localhost", "[::1]"].includes(hostname)) {
      throw new Error(`Refus de lancer les tests d'intégration sur ${hostname} : base non locale.`);
    }
  }

  // Sur une machine qui vient de démarrer, les premiers codes partiraient sans code.
  await waitForEmailTemplates(config);

  project.provide("supabase", config);
}
