import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { cookies } from "next/headers";

import { authCookieOptions } from "@/lib/supabase/cookie-options";

// Lie une inscription en attente au navigateur qui en connaît le mot de passe : la preuve est dans
// un cookie, son empreinte dans les métadonnées du compte. Un code saisi ailleurs confirme
// l'adresse, mais le mot de passe est alors à rechoisir (docs/DECISIONS.md, D-036).
export const PROOF_COOKIE = "ptm_signup";

const PROOF_MAX_AGE_SECONDS = 24 * 60 * 60;

export function newProof(): string {
  return randomBytes(32).toString("base64url");
}

export function proofDigest(proof: string): string {
  return createHash("sha256").update(proof).digest("hex");
}

export function proofMatches(proof: string | undefined, digest: string): boolean {
  if (!proof) return false;

  const actual = Buffer.from(proofDigest(proof));
  const expected = Buffer.from(digest);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function rememberProof(proof: string): Promise<void> {
  (await cookies()).set(PROOF_COOKIE, proof, { ...authCookieOptions(), maxAge: PROOF_MAX_AGE_SECONDS });
}

export async function readProof(): Promise<string | undefined> {
  return (await cookies()).get(PROOF_COOKIE)?.value;
}

export async function forgetProof(): Promise<void> {
  (await cookies()).delete(PROOF_COOKIE);
}
