import "server-only";

import { getServerEnv } from "@/lib/env.server";

import { AppError } from "./errors";
import { logger } from "./logger";

const ENDPOINT = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TIMEOUT_MS = 5000;

export type TurnstileResult = "valid" | "invalid" | "unavailable";

// Codes de Cloudflare qui accusent le service ou notre configuration, pas la personne.
const serverSideCodes = new Set(["internal-error", "missing-input-secret", "invalid-input-secret", "bad-request"]);

type Verdict = { success?: unknown; "error-codes"?: unknown };

/** Fait vérifier par Cloudflare le jeton produit par le widget Turnstile. */
export async function verifyTurnstile(token: unknown, remoteIp: string | null = null): Promise<TurnstileResult> {
  if (typeof token !== "string" || token === "" || token.length > 2048) return "invalid";

  const secret = getServerEnv().TURNSTILE_SECRET_KEY;
  if (!secret) {
    logger.error("turnstile.not_configured");
    return "unavailable";
  }

  const form = new URLSearchParams({ secret, response: token });
  if (remoteIp) form.set("remoteip", remoteIp);

  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) {
      logger.warn("turnstile.http_error", { status: response.status });
      return "unavailable";
    }

    const verdict = (await response.json()) as Verdict;
    if (verdict.success === true) return "valid";

    const codes = Array.isArray(verdict["error-codes"]) ? (verdict["error-codes"] as unknown[]) : [];
    if (codes.some((code) => typeof code === "string" && serverSideCodes.has(code))) {
      logger.error("turnstile.service_error", { codes });
      return "unavailable";
    }
    return "invalid";
  } catch (error) {
    logger.warn("turnstile.unreachable", { error });
    return "unavailable";
  }
}

/** Laisse passer seulement un jeton vérifié. En cas de doute, c'est non. */
export async function requireTurnstile(token: unknown, remoteIp: string | null = null): Promise<void> {
  const result = await verifyTurnstile(token, remoteIp);
  if (result === "invalid") throw new AppError("FORBIDDEN", { message: "jeton Turnstile refusé" });
  if (result === "unavailable") throw new AppError("SERVICE_UNAVAILABLE", { message: "Turnstile indisponible" });
}
