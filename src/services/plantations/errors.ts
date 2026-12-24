import "server-only";

import { AppError } from "@/lib/security/errors";

type DatabaseError = { code?: string | null; message?: string };

// Les codes PL… sont levés par les fonctions de la migration « déclaration des plantations ».
const known: Record<string, () => AppError> = {
  PL403: () => new AppError("ACCOUNT_SUSPENDED"),
  PL404: () => new AppError("NOT_FOUND"),
  PL409: () => new AppError("CONFLICT"),
  PL429: () => new AppError("RATE_LIMITED", { retryAfterSeconds: 3600 }),
  // Codes de la migration « boutiques ».
  PLS01: () => new AppError("SHOP_LIMIT"),
  PLS02: () => new AppError("SHOP_LOCALITY_TAKEN"),
  // Codes de la migration « produits ».
  PLP01: () => new AppError("PRODUCT_LIMIT"),
  PLP02: () => new AppError("CONFLICT"),
  "23505": () => new AppError("CONFLICT"),
  "42501": () => new AppError("FORBIDDEN"),
};

/** Traduit une erreur de PostgREST en erreur de l'API. Le détail reste pour les journaux. */
export function fromDatabase(error: DatabaseError): AppError {
  const code = error.code ?? "";
  const translate = known[code];
  if (translate) return translate();

  const options = { message: error.message, cause: error };
  // Classe 22 : valeur illisible. Classe 23 : contrainte refusée.
  if (/^2[23]/.test(code)) return new AppError("VALIDATION_FAILED", { ...options, fields: ["body"] });
  return new AppError("SERVICE_UNAVAILABLE", options);
}

/**
 * La base a-t-elle refusé l'écriture ? Sans code de refus (coupure, délai dépassé), la
 * transaction a peut-être abouti : on ne défait alors rien de ce qui l'accompagne.
 */
export function wasRefused(error: DatabaseError): boolean {
  return /^(?:PL|22|23|42)/.test(error.code ?? "");
}
