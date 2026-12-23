import "server-only";

// La configuration de SasPay, ou `null` quand les dons doivent rester fermés. Chez SasPay, c'est
// l'adresse appelée qui choisit entre essais et argent réel, pas le préfixe de la clé : les deux
// sont donc vérifiés l'un contre l'autre.

import { getServerEnv } from "@/lib/env.server";
import { logger } from "@/lib/security/logger";

export const saspayUrls = {
  sandbox: "https://sandbox-api.saspay.me/api/v1",
  live: "https://api.saspay.me/api/v1",
} as const;

export type SaspayConfig = {
  apiUrl: string;
  secretKey: string;
  webhookSecret: string;
  /** `local` : le faux serveur des tests. */
  mode: "sandbox" | "live" | "local";
};

const localUrl = /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}(\/|$)/;

function modeOf(apiUrl: string): SaspayConfig["mode"] | null {
  if (apiUrl === saspayUrls.live) return "live";
  if (apiUrl === saspayUrls.sandbox) return "sandbox";
  return localUrl.test(apiUrl) ? "local" : null;
}

/** Pourquoi la configuration présente est refusée, ou `null` si elle est acceptable. */
function refusal(mode: SaspayConfig["mode"] | null, secretKey: string, runtime: string | undefined): string | null {
  if (!mode) return "SASPAY_API_URL inconnue";
  // Sur le site en ligne, un paiement d'essai donnerait un reçu sans aucun argent.
  if (runtime === "production" && mode !== "live") return "adresse d'essai interdite en production";
  if (mode === "live" && secretKey.startsWith("sk_test_")) return "clé d'essai sur l'adresse réelle";
  if (mode === "sandbox" && secretKey.startsWith("sk_live_")) return "clé réelle sur l'adresse d'essai";
  return null;
}

export function getSaspayConfig(): SaspayConfig | null {
  const env = getServerEnv();
  const secretKey = env.SASPAY_SECRET_KEY;
  const webhookSecret = env.SASPAY_WEBHOOK_SECRET;
  if (!secretKey || !webhookSecret) return null;

  const apiUrl = (env.SASPAY_API_URL ?? saspayUrls.sandbox).replace(/\/+$/, "");
  const mode = modeOf(apiUrl);
  const problem = refusal(mode, secretKey, process.env.VERCEL_ENV);
  if (problem || !mode) {
    logger.error("payments.misconfigured", { problem });
    return null;
  }
  return { apiUrl, secretKey, webhookSecret, mode };
}
