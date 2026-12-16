import "server-only";

import { createAdminSupabase } from "@/lib/supabase/admin";
import type { Database } from "@/types/supabase";

type AuditRow = Database["public"]["Tables"]["audit_logs"]["Insert"];

/** Ajoute une ligne au journal d'audit. Seul le serveur en a le droit. */
export async function insertAuditLog(row: AuditRow): Promise<void> {
  const { error } = await createAdminSupabase().from("audit_logs").insert(row);
  if (error) throw new Error("Écriture dans audit_logs impossible", { cause: error });
}
