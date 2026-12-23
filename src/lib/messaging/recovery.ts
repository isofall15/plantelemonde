// Le code de secours : il rend ses messages à une personne qui change de téléphone. Il chiffre sa
// clé privée avant de la confier au serveur, qui ne voit jamais le code.
//
// Des chiffres seulement : le clavier à chiffres suffit, et on les recopie sans savoir lire.

import { fromBase64, randomBytes, toBase64 } from "./crypto";

/** 24 chiffres, soit environ 80 bits : impossible à deviner, même avec la base entre les mains. */
export const RECOVERY_CODE_DIGITS = 24;
export const VAULT_ITERATIONS = 600_000;

/** La clé privée chiffrée par le code, telle que le serveur la garde. */
export type Vault = { wrappedKey: string; salt: string; iv: string; iterations: number };

/** À qui appartient le coffre : servi à une autre personne ou avec une autre clé, il ne s'ouvre pas. */
export type VaultOwner = { userId: string; publicKey: string };

export function createRecoveryCode(): string {
  let code = "";
  while (code.length < RECOVERY_CODE_DIGITS) {
    for (const byte of randomBytes(RECOVERY_CODE_DIGITS)) {
      // Au-delà de 249, certains chiffres sortiraient plus souvent que d'autres.
      if (byte < 250 && code.length < RECOVERY_CODE_DIGITS) code += byte % 10;
    }
  }
  return code;
}

/** Par groupes de quatre, pour le recopier. */
export const formatRecoveryCode = (code: string): string => code.match(/.{1,4}/g)?.join(" ") ?? "";

/** Ce qui a été tapé, réduit à ses chiffres. Les chiffres arabes et persans comptent aussi. */
export const readRecoveryCode = (typed: string): string =>
  typed
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 0xf))
    .replace(/[^0-9]/g, "");

const encoder = new TextEncoder();

async function wrappingKey(code: string, salt: string, iterations: number, usage: "encrypt" | "decrypt") {
  const base = await crypto.subtle.importKey("raw", encoder.encode(code), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: fromBase64(salt), iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
}

const ownerData = ({ userId, publicKey }: VaultOwner) =>
  encoder.encode(JSON.stringify(["plantelemonde-vault-v1", userId, publicKey]));

export async function wrapPrivateKey(
  privateKey: Uint8Array<ArrayBuffer>,
  code: string,
  owner: VaultOwner,
  iterations = VAULT_ITERATIONS,
): Promise<Vault> {
  const salt = toBase64(randomBytes(16));
  const iv = toBase64(randomBytes(12));
  const wrapped = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: fromBase64(iv), additionalData: ownerData(owner) },
    await wrappingKey(code, salt, iterations, "encrypt"),
    privateKey,
  );
  return { wrappedKey: toBase64(wrapped), salt, iv, iterations };
}

/** `null` : ce n'est pas le bon code. */
export async function unwrapPrivateKey(
  { wrappedKey, salt, iv, iterations }: Vault,
  code: string,
  owner: VaultOwner,
): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const bytes = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(iv), additionalData: ownerData(owner) },
      await wrappingKey(code, salt, iterations, "decrypt"),
      fromBase64(wrappedKey),
    );
    return new Uint8Array(bytes);
  } catch {
    return null;
  }
}
