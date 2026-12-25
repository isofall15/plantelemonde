import "server-only";

import type { AuditAction } from "@/constants/audit";
import { insertAuditLog } from "@/services/security/audit-store";
import type { Database } from "@/types/supabase";

import { clientIpHash } from "./ip";
import { logger, redact } from "./logger";

type Json = Database["public"]["Tables"]["audit_logs"]["Insert"]["metadata"];

export type AuditEntry = {
  /** Une action du registre src/constants/audit.ts. */
  action: AuditAction;
  /** Type de l'objet touché, comme `plantation`. */
  entity: string;
  entityId?: string | null;
  actorId: string | null;
  headers: Headers;
  metadata?: Record<string, unknown>;
};

/**
 * Inscrit une action sensible au journal d'audit. L'action a déjà eu lieu quand on arrive ici :
 * un échec d'écriture est signalé dans les journaux, il ne fait pas échouer la réponse.
 */
export async function recordAudit(entry: AuditEntry): Promise<void> {
  try {
    await insertAuditLog({
      action: entry.action,
      entity: entry.entity,
      entity_id: entry.entityId ?? null,
      actor_id: entry.actorId,
      ip_hash: clientIpHash(entry.headers),
      metadata: redact(entry.metadata ?? {}) as Json,
    });
  } catch (error) {
    logger.error("audit.write_failed", { action: entry.action, entity: entry.entity, error });
  }
}
