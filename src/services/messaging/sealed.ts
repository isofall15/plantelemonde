import "server-only";

// Ce qui accompagne un texte chiffré, tel que la base le rend.

import { z } from "zod";

import type { Sealed } from "@/lib/messaging/crypto";

export const sealedSchema = z.object({
  version: z.number().int(),
  salt: z.string(),
  iv: z.string(),
  senderKey: z.uuid(),
  recipientKey: z.uuid(),
});

export const SEALED_COLUMNS = "cipher_version, salt, iv, sender_key, recipient_key";

export type SealedRow = {
  cipher_version: number | null;
  salt: string | null;
  iv: string | null;
  sender_key: string | null;
  recipient_key: string | null;
};

/** `null` : un message d'avant le chiffrement, en clair. La base garantit « tout ou rien ». */
export function sealedOf(row: SealedRow): Sealed | null {
  if (!row.cipher_version || !row.salt || !row.iv || !row.sender_key || !row.recipient_key) return null;
  return {
    version: row.cipher_version,
    salt: row.salt,
    iv: row.iv,
    senderKey: row.sender_key,
    recipientKey: row.recipient_key,
  };
}
