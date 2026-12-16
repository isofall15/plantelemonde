import "server-only";

import { getPublicEnv, parseEnv, serverEnvSchema, type ServerEnv } from "./env";

export function getServerEnv(): ServerEnv {
  return parseEnv(serverEnvSchema, process.env);
}

/**
 * Valide les variables publiques et serveur au démarrage.
 * En production, une configuration invalide est une erreur. En développement,
 * elle est signalée sans bloquer, pour pouvoir travailler avant d'avoir Supabase.
 */
export function validateEnvAtStartup(): void {
  const errors: string[] = [];
  for (const read of [getPublicEnv, getServerEnv]) {
    try {
      read();
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (errors.length === 0) return;

  const message = errors.join("\n");
  if (process.env.NODE_ENV === "production") throw new Error(message);
  console.warn(message);
}
