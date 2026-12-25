import "server-only";

// Les réglages lus par le serveur. Gardés trente secondes en mémoire : un changement atteint tous
// les serveurs dans ce délai. Base illisible : les valeurs par défaut, qui laissent le site ouvert.

import { defaultSettings, settingKeys, type Settings, type SwitchSetting } from "@/constants/settings";
import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import { createAdminSupabase } from "@/lib/supabase/admin";

const TTL_MS = 30_000;
let cached: { at: number; value: Settings } | null = null;

export function forgetSettings(): void {
  cached = null;
}

export async function readSettings(): Promise<Settings> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  try {
    const { data, error } = await createAdminSupabase()
      .from("app_settings")
      .select("key, value")
      .limit(settingKeys.length);
    if (error) throw error;
    const value: Record<string, unknown> = { ...defaultSettings };
    for (const row of data) {
      // La base vérifie le type ; on n'accepte que les clés connues.
      if (Object.hasOwn(defaultSettings, row.key)) value[row.key] = row.value;
    }
    cached = { at: Date.now(), value: value as Settings };
    return cached.value;
  } catch (error) {
    logger.warn("settings.not_read", { error });
    return defaultSettings;
  }
}

/** Lève `FEATURE_CLOSED` quand l'administration a fermé cette porte. */
export async function assertOpen(key: SwitchSetting): Promise<void> {
  if (!(await readSettings())[key]) throw new AppError("FEATURE_CLOSED");
}
