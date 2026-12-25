import "server-only";

// Pagination commune aux listes de l'administration : de la plus récente à la plus ancienne, par
// curseur sur (date, identifiant).

import { AppError } from "@/lib/security/errors";
import { decodeCursor, encodeCursor, type Cursor } from "@/services/plantations/cursor";

export type Page<T> = { items: T[]; nextCursor: string | null };

/** Le curseur de l'adresse. Une adresse abîmée rend la première page. */
export function readCursor(value: string | undefined): Cursor | null {
  if (!value) return null;
  try {
    return decodeCursor(value);
  } catch (error) {
    if (error instanceof AppError && error.code === "VALIDATION_FAILED") return null;
    throw error;
  }
}

/** La requête demande une ligne de plus que la page : elle dit s'il y a une suite. */
export function pageOf<R, T>(rows: R[], size: number, keyOf: (row: R) => Cursor, map: (row: R) => T): Page<T> {
  const shown = rows.slice(0, size);
  const last = shown.at(-1);
  return {
    items: shown.map(map),
    nextCursor: rows.length > shown.length && last ? encodeCursor(keyOf(last)) : null,
  };
}
