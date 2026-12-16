// Exécuté une fois par Next.js au démarrage du serveur.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { validateEnvAtStartup } = await import("@/lib/env.server");
  validateEnvAtStartup();
}
