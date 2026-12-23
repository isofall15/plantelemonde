import "server-only";

import { features } from "@/constants/features";
import { logger } from "@/lib/security/logger";
import type { SocialCounts } from "@/lib/social/types";
import { createPublicSupabase } from "@/lib/supabase/public";

const TIMEOUT_MS = 5000;

/**
 * Les compteurs des arbres publiés, lus dans la table tenue par déclencheurs. En cas d'échec, les
 * arbres n'ont simplement pas de compteurs à l'écran : jamais de zéro inventé.
 */
export async function readSocialCounts(ids: readonly string[]): Promise<Map<string, SocialCounts>> {
  if (!features.social || ids.length === 0) return new Map();
  try {
    const { data, error } = await createPublicSupabase()
      .rpc("social_counts", { p_ids: [...ids] })
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (error) throw error;
    return new Map(data.map(({ plantation_id, ...counts }) => [plantation_id, counts]));
  } catch (error) {
    logger.warn("social.counts_unavailable", { error });
    return new Map();
  }
}
