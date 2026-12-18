// Le curseur de la galerie : la date de plantation et l'identifiant de la dernière ligne servie.
// Il revient du navigateur : la forme est revérifiée avant d'entrer dans la requête.

import { z } from "zod";

const cursorSchema = z.tuple([z.iso.date(), z.uuid()]);

export type GalleryCursor = z.output<typeof cursorSchema>;

export function encodeCursor(cursor: GalleryCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

/** Le curseur lu, ou `null` s'il n'a pas la bonne forme. */
export function decodeCursor(value: string): GalleryCursor | null {
  try {
    const result = cursorSchema.safeParse(JSON.parse(Buffer.from(value, "base64url").toString()));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
