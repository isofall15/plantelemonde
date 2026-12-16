import "server-only";

import { AppError } from "@/lib/security/errors";
import { createAdminSupabase } from "@/lib/supabase/admin";

export type RateLimitRule = {
  /** Tentatives permises par fenêtre. */
  max: number;
  windowSeconds: number;
  /** Durée du blocage une fois `max` dépassé. Sans valeur : jusqu'à la fin de la fenêtre. */
  blockSeconds?: number;
};

export type RateLimitVerdict = {
  allowed: boolean;
  retryAfterSeconds: number;
};

/** Compte une tentative pour `key`, avec la fonction `check_rate_limit` de la base. */
export async function consumeRateLimit(key: string, rule: RateLimitRule): Promise<RateLimitVerdict> {
  const { data, error } = await createAdminSupabase().rpc("check_rate_limit", {
    key,
    max: rule.max,
    window_seconds: rule.windowSeconds,
    block_seconds: rule.blockSeconds ?? 0,
  });

  // Sans réponse de la base, on ne sait pas compter : la requête est refusée.
  const row = data?.[0];
  if (error || !row) {
    throw new AppError("SERVICE_UNAVAILABLE", { message: "check_rate_limit indisponible", cause: error });
  }
  return { allowed: row.allowed, retryAfterSeconds: row.retry_after_seconds };
}
