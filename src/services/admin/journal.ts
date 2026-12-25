import "server-only";

// Le journal d'audit, en lecture seule, pour les administrateurs. Lu avec leur session : la RLS
// revérifie le rôle. Aucune écriture possible : la base refuse la modification et la suppression.

import { z } from "zod";

import { auditActions, type AuditAction, type AuditCategory } from "@/constants/audit";
import { adminLimits } from "@/constants/limits";
import type { CurrentUser } from "@/lib/auth/current-user";
import { fullName } from "@/lib/gallery/cards";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import type { AuditSearch } from "@/lib/validations/admin-tools";
import { fromDatabase } from "@/services/plantations/errors";

import { assertAdmin } from "./access";
import type { Page } from "./list";

export type JournalEntry = {
  id: number;
  /** `null` : une action qui n'est plus au registre. */
  action: AuditAction | null;
  rawAction: string;
  category: AuditCategory | null;
  at: string;
  actor: string | null;
  entity: string;
  entityId: string | null;
  details: [string, string][];
};

const isKnown = (action: string): action is AuditAction => Object.hasOwn(auditActions, action);

/** La personne cherchée, ou `null` si personne ne correspond. */
async function actorId(query: string): Promise<string | null> {
  if (z.uuid().safeParse(query).success) return query;
  if (!query.includes("@")) return null;
  const { data, error } = await createAdminSupabase().rpc("user_id_by_email", { p_email: query });
  if (error) throw fromDatabase(error);
  return data || null;
}

/** Les détails d'une ligne, en textes courts, sans l'identifiant de requête. */
function detailsOf(metadata: unknown): [string, string][] {
  if (typeof metadata !== "object" || metadata === null) return [];
  return Object.entries(metadata)
    .filter(([key]) => key !== "requestId")
    .slice(0, 8)
    .map(([key, value]) => [key, (typeof value === "string" ? value : JSON.stringify(value)).slice(0, 500)]);
}

export async function listJournal(viewer: CurrentUser, search: AuditSearch): Promise<Page<JournalEntry>> {
  assertAdmin(viewer);
  const supabase = await createServerSupabase();
  let query = supabase.from("audit_logs").select("id, actor_id, action, entity, entity_id, metadata, created_at");
  if (search.action) query = query.eq("action", search.action);
  if (search.acteur) {
    const id = await actorId(search.acteur);
    if (!id) return { items: [], nextCursor: null };
    query = query.eq("actor_id", id);
  }
  if (search.depuis) query = query.gte("created_at", `${search.depuis}T00:00:00Z`);
  if (search.jusqua) {
    query = query.lt("created_at", new Date(Date.parse(`${search.jusqua}T00:00:00Z`) + 86_400_000).toISOString());
  }
  // Les identifiants croissent avec le temps : le dernier lu suffit comme curseur.
  if (search.suite && /^\d{1,18}$/.test(search.suite)) query = query.lt("id", Number(search.suite));
  const { data, error } = await query.order("id", { ascending: false }).limit(adminLimits.pageSize + 1);
  if (error) throw fromDatabase(error);

  const shown = data.slice(0, adminLimits.pageSize);
  const ids = [...new Set(shown.flatMap((row) => (row.actor_id ? [row.actor_id] : [])))];
  const names = new Map<string, string>();
  if (ids.length > 0) {
    const found = await supabase.from("profiles").select("id, first_name, last_name").in("id", ids).limit(ids.length);
    if (found.error) throw fromDatabase(found.error);
    for (const row of found.data) names.set(row.id, fullName(row.first_name, row.last_name));
  }

  return {
    items: shown.map((row) => ({
      id: row.id,
      action: isKnown(row.action) ? row.action : null,
      rawAction: row.action,
      category: isKnown(row.action) ? auditActions[row.action] : null,
      at: row.created_at,
      actor: (row.actor_id && names.get(row.actor_id)) || null,
      entity: row.entity,
      entityId: row.entity_id,
      details: detailsOf(row.metadata),
    })),
    nextCursor: data.length > shown.length ? String(shown.at(-1)!.id) : null,
  };
}
