// Le curseur de la liste des produits : la valeur de tri et l'identifiant de la dernière ligne
// servie. Il revient du navigateur : la forme est revérifiée avant d'entrer dans la requête.

import { z } from "zod";

import type { ProductSort } from "@/constants/products";

const cursorSchema = z.union([
  // Une date telle que PostgreSQL l'écrit : « 2026-12-24 18:00:00.123456+00 ».
  z.tuple([z.literal("date"), z.string().regex(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/), z.uuid()]),
  z.tuple([z.literal("price"), z.string().regex(/^\d{1,10}(\.\d{1,2})?$/), z.uuid()]),
]);

const kindOf = (sort: ProductSort) => (sort === "price_asc" || sort === "price_desc" ? "price" : "date");

export function encodeProductCursor(sort: ProductSort, value: string, id: string): string {
  return Buffer.from(JSON.stringify([kindOf(sort), value, id])).toString("base64url");
}

/** Le curseur lu, ou `null` : forme inattendue, ou curseur d'un autre tri. */
export function decodeProductCursor(sort: ProductSort, cursor: string): { value: string; id: string } | null {
  try {
    const result = cursorSchema.safeParse(JSON.parse(Buffer.from(cursor, "base64url").toString()));
    if (!result.success) return null;
    const [kind, value, id] = result.data;
    return kind === kindOf(sort) ? { value, id } : null;
  } catch {
    return null;
  }
}
