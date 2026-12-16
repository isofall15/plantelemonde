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

/** Statuts d'une passerelle qui n'a pas obtenu de réponse de la base ; 0 : pas de réponse du tout. */
const GATEWAY_FAILURES: ReadonlySet<number> = new Set([0, 502, 503, 504]);

/** Compte une tentative pour `key`, avec la fonction `check_rate_limit` de la base. */
export async function consumeRateLimit(key: string, rule: RateLimitRule): Promise<RateLimitVerdict> {
  const count = () =>
    createAdminSupabase().rpc("check_rate_limit", {
      key,
      max: rule.max,
      window_seconds: rule.windowSeconds,
      block_seconds: rule.blockSeconds ?? 0,
    });

  let { data, error, status } = await count();
  // Une connexion fermée en cours de route ne doit pas refuser une connexion valable. Au pire, la
  // tentative est comptée deux fois.
  if (error && GATEWAY_FAILURES.has(status)) ({ data, error, status } = await count());

  // Sans réponse de la base, on ne sait pas compter : la requête est refusée.
  const row = data?.[0];
  if (error || !row) {
    throw new AppError("SERVICE_UNAVAILABLE", { message: "check_rate_limit indisponible", cause: error });
  }
  return { allowed: row.allowed, retryAfterSeconds: row.retry_after_seconds };
}
