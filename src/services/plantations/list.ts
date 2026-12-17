import "server-only";

import { z } from "zod";

import { plantationLimits } from "@/constants/limits";
import { AppError } from "@/lib/security/errors";
import { createServerSupabase } from "@/lib/supabase/server";
import type { ListPlantationsQuery } from "@/lib/validations/plantation";

import { fromDatabase } from "./errors";
import { ownColumns, withSignedPhotos, type OwnPlantation } from "./view";

// Le curseur est la dernière ligne servie : sa date de déclaration et son identifiant. Il revient
// du navigateur : les deux valeurs sont revalidées avant d'entrer dans un filtre.
const cursorSchema = z.tuple([z.iso.datetime({ offset: true }), z.uuid()]);

type Cursor = z.output<typeof cursorSchema>;

function encode(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

function decode(value: string): Cursor {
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

export type OwnPlantationPage = {
  items: OwnPlantation[];
  /** À renvoyer dans `cursor` pour la page suivante ; `null` sur la dernière. */
  next_cursor: string | null;
};

/** Les déclarations de cette personne, des plus récentes aux plus anciennes. */
export async function listOwnPlantations(
  userId: string,
  query: ListPlantationsQuery,
  pageSize: number = plantationLimits.pageSize,
): Promise<OwnPlantationPage> {
  const cursor = query.cursor === undefined ? null : decode(query.cursor);
  const supabase = await createServerSupabase();

  let request = supabase
    .from("plantations")
    .select(ownColumns)
    .eq("user_id", userId)
    .order("declared_at", { ascending: false })
    .order("id", { ascending: false })
    // Une ligne de plus que la page dit s'il y a une suite, sans compter.
    .limit(pageSize + 1);
  if (query.status) request = request.eq("status", query.status);
  if (cursor) {
    const [declaredAt, id] = cursor;
    request = request.or(`declared_at.lt."${declaredAt}",and(declared_at.eq."${declaredAt}",id.lt.${id})`);
  }

  const { data, error } = await request;
  if (error) throw fromDatabase(error);

  const page = data.slice(0, pageSize);
  const last = page.at(-1);
  return {
    items: await withSignedPhotos(supabase, page),
    next_cursor: data.length > page.length && last ? encode([last.declared_at, last.id]) : null,
  };
}
