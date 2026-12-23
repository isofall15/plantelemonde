import "server-only";

// Lien signé à durée limitée vers un don : le seul moyen, pour une personne sans compte, de suivre
// son paiement et de relire son reçu. Le jeton ne contient rien de personnel.

import { createHmac, timingSafeEqual } from "node:crypto";

import { getServerEnv } from "@/lib/env.server";

function linkKey(): Buffer {
  // Clé propre à cet usage, dérivée : la clé de service ne signe jamais rien directement.
  return createHmac("sha256", getServerEnv().SUPABASE_SERVICE_ROLE_KEY)
    .update("plantelemonde:donation-link:v1")
    .digest();
}

const sign = (txRef: string, expiresAt: number) =>
  createHmac("sha256", linkKey()).update(`${txRef}.${expiresAt}`).digest("base64url");

export function createReceiptToken(txRef: string, expiresAtSeconds: number): string {
  return `${expiresAtSeconds}.${sign(txRef, expiresAtSeconds)}`;
}

export function isReceiptTokenValid(
  token: string | null | undefined,
  txRef: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
  const match = /^(\d{1,12})\.([A-Za-z0-9_-]{43})$/.exec(token ?? "");
  if (!match?.[1] || !match[2]) return false;

  const expiresAt = Number(match[1]);
  if (expiresAt < nowSeconds) return false;
  return timingSafeEqual(Buffer.from(match[2]), Buffer.from(sign(txRef, expiresAt)));
}
