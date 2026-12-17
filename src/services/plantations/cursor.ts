import "server-only";

import { z } from "zod";

import { AppError } from "@/lib/security/errors";

// Pagination par curseur : la dernière ligne servie, donnée par une date et un identifiant. Le
// curseur revient du navigateur : les deux valeurs sont revalidées avant d'entrer dans un filtre.
const cursorSchema = z.tuple([z.iso.datetime({ offset: true }), z.uuid()]);

export type Cursor = z.output<typeof cursorSchema>;

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

export function decodeCursor(value: string): Cursor {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(Buffer.from(value, "base64url").toString());
  } catch {
    // Traité ci-dessous, avec les curseurs de mauvaise forme.
  }
  const result = cursorSchema.safeParse(parsed);
  if (!result.success) throw new AppError("VALIDATION_FAILED", { fields: ["query.cursor"] });
  return result.data;
}

/** Filtre PostgREST des lignes situées après le curseur, dans l'ordre (date, id) demandé. */
export function afterCursor(column: string, [date, id]: Cursor, ascending: boolean): string {
  const compare = ascending ? "gt" : "lt";
  return `${column}.${compare}."${date}",and(${column}.eq."${date}",id.${compare}.${id})`;
}
