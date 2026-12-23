import "server-only";

// Signature d'un webhook SasPay (docs.saspay.me/api-reference/webhooks) : HMAC-SHA256, en
// hexadécimal, de « horodatage.corps » avec le secret du webhook. L'horodatage est signé : il ne
// peut pas être rajeuni, et un envoi capté ne se rejoue pas au-delà de la tolérance.

import { createHmac, timingSafeEqual } from "node:crypto";

export const signatureToleranceSeconds = 300;

export const signWebhook = (rawBody: string, timestamp: string, secret: string): string =>
  createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");

/** Vrai seulement pour un appel signé et récent. Sans secret configuré, tout est refusé. */
export function verifyWebhookSignature(
  rawBody: string,
  headers: Headers,
  secret: string | undefined,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
  if (!secret) return false;

  const signature = headers.get("x-webhook-signature");
  const timestamp = headers.get("x-webhook-timestamp");
  if (!signature || !timestamp || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(nowSeconds - Number(timestamp)) > signatureToleranceSeconds) return false;

  const expected = Buffer.from(signWebhook(rawBody, timestamp, secret));
  const received = Buffer.from(signature);
  // La comparaison prend le même temps quel que soit le premier caractère différent.
  return received.length === expected.length && timingSafeEqual(received, expected);
}
