import "server-only";

import { consumeRateLimit, type RateLimitRule } from "@/services/security/rate-limit-store";

import { AppError } from "./errors";
import { clientIpHash } from "./ip";

export type { RateLimitRule };

type Subject = {
  /** Ce qui est limité : la clé de la route ou de l'action dans le registre. */
  scope: string;
  headers: Headers;
  userId: string | null;
};

/**
 * Compte la tentative pour l'adresse du client et, s'il est connecté, pour son compte : changer
 * de réseau ne remet pas le compteur du compte à zéro, changer de compte pas celui du réseau.
 * Lève `RATE_LIMITED` si l'une des deux limites est dépassée.
 */
export async function enforceRateLimit(rule: RateLimitRule, { scope, headers, userId }: Subject): Promise<void> {
  const keys = [`${scope}|ip:${clientIpHash(headers)}`];
  if (userId) keys.push(`${scope}|user:${userId}`);

  const verdicts = await Promise.all(keys.map((key) => consumeRateLimit(key, rule)));
  const refused = verdicts.filter((verdict) => !verdict.allowed);
  if (refused.length === 0) return;

  throw new AppError("RATE_LIMITED", {
    retryAfterSeconds: Math.max(...refused.map((verdict) => verdict.retryAfterSeconds)),
  });
}
