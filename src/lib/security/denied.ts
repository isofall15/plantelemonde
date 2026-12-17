import "server-only";

import { getCurrentUser, type CurrentUser } from "@/lib/auth/current-user";
import { requireRole } from "@/lib/auth/guards";
import { consumeRateLimit, type RateLimitRule } from "@/services/security/rate-limit-store";

import { recordAudit } from "./audit";
import { AppError } from "./errors";
import { clientIpHash } from "./ip";
import { logger } from "./logger";
import { staffRoles, type AppRole } from "./route-policy";

// Les accès refusés à l'administration vont au journal d'audit. Le journal ne s'efface pas : une
// même personne ne peut y écrire qu'un nombre borné de refus par heure.
const rule: RateLimitRule = { max: 20, windowSeconds: 3600 };

/** Ces rôles sont-ils ceux d'une zone, d'une route ou d'une action de l'administration ? */
export function guardsAdministration(roles: readonly AppRole[] | undefined): boolean {
  const staff: readonly AppRole[] = staffRoles;
  return roles !== undefined && roles.length > 0 && roles.every((role) => staff.includes(role));
}

/**
 * Inscrit un refus d'accès. Ne lève jamais : la réponse à la personne ne dépend pas du journal.
 * `scope` dit ce qui était visé : une zone, une route ou une action.
 */
export async function recordDeniedAccess(scope: string, readHeaders: () => Headers | Promise<Headers>): Promise<void> {
  try {
    const headers = await readHeaders();
    const actorId = (await getCurrentUser())?.id ?? null;
    const verdict = await consumeRateLimit(`admin.access_denied|${actorId ?? clientIpHash(headers)}`, rule);
    if (!verdict.allowed) return;
    await recordAudit({ action: "admin.access_denied", entity: "admin", actorId, headers, metadata: { scope } });
  } catch (error) {
    logger.error("audit.denied_not_recorded", { scope, error });
  }
}

/** `requireRole`, qui inscrit le refus au journal quand c'est l'administration qui était visée. */
export async function requireRoleFor(roles: readonly AppRole[], scope: string, headers: Headers): Promise<CurrentUser> {
  try {
    return await requireRole(roles);
  } catch (error) {
    const refused = error instanceof AppError && (error.code === "FORBIDDEN" || error.code === "ACCOUNT_SUSPENDED");
    if (refused && guardsAdministration(roles)) await recordDeniedAccess(scope, () => headers);
    throw error;
  }
}
