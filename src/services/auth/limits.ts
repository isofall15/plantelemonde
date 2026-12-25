import "server-only";

import { AppError } from "@/lib/security/errors";
import { clientIpHash, getClientIp, hashIdentifier } from "@/lib/security/ip";
import { verifyTurnstile } from "@/lib/security/turnstile";
import { consumeRateLimit, type RateLimitRule } from "@/services/security/rate-limit-store";

// Limites par adresse e-mail. Celles par adresse IP sont dans route-policy.ts, appliquées par
// withAction : changer de réseau ne remet pas ces compteurs-ci à zéro.
export const emailLimits = {
  signUp: { max: 5, windowSeconds: 3600 },
  logIn: { max: 10, windowSeconds: 900, blockSeconds: 900 },
  verifyCode: { max: 5, windowSeconds: 600, blockSeconds: 600 },
  resendCode: { max: 5, windowSeconds: 3600 },
  requestPasswordReset: { max: 5, windowSeconds: 3600, blockSeconds: 3600 },
  resetPassword: { max: 5, windowSeconds: 600, blockSeconds: 900 },
  changePassword: { max: 5, windowSeconds: 900, blockSeconds: 900 },
  confirmIdentity: { max: 5, windowSeconds: 900, blockSeconds: 900 },
  deleteAccount: { max: 5, windowSeconds: 900, blockSeconds: 900 },
} as const satisfies Record<string, RateLimitRule>;

/** Essais de connexion au-delà desquels Turnstile est demandé. */
export const captchaThresholds = {
  email: { max: 3, windowSeconds: 900 },
  ip: { max: 10, windowSeconds: 900 },
} as const satisfies Record<string, RateLimitRule>;

// L'adresse n'est pas écrite dans la table des compteurs : seule son empreinte.
function emailKey(scope: string, email: string): string {
  return `auth.${scope}|email:${hashIdentifier(`email:${email}`)}`;
}

/** Compte un essai pour cette adresse. Lève `RATE_LIMITED`, avec le délai, quand c'est trop. */
export async function enforceEmailLimit(scope: keyof typeof emailLimits, email: string): Promise<void> {
  const verdict = await consumeRateLimit(emailKey(scope, email), emailLimits[scope]);
  if (!verdict.allowed) throw new AppError("RATE_LIMITED", { retryAfterSeconds: verdict.retryAfterSeconds });
}

/** Compte un essai de connexion et dit s'il doit être accompagné d'un jeton Turnstile. */
export async function isCaptchaDue(email: string, headers: Headers): Promise<boolean> {
  const verdicts = await Promise.all([
    consumeRateLimit(emailKey("logIn.captcha", email), captchaThresholds.email),
    consumeRateLimit(`auth.logIn.captcha|ip:${clientIpHash(headers)}`, captchaThresholds.ip),
  ]);
  return verdicts.some((verdict) => !verdict.allowed);
}

/** Laisse passer un jeton Turnstile vérifié. Absent ou refusé : `CAPTCHA_REQUIRED`. */
export async function assertHuman(token: string | undefined, headers: Headers): Promise<void> {
  const result = await verifyTurnstile(token, getClientIp(headers));
  if (result === "valid") return;
  if (result === "invalid") throw new AppError("CAPTCHA_REQUIRED");
  throw new AppError("SERVICE_UNAVAILABLE", { message: "Turnstile indisponible" });
}
