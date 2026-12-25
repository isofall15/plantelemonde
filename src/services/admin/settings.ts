import "server-only";

import type { Settings } from "@/constants/settings";
import type { CurrentUser } from "@/lib/auth/current-user";
import { recordAudit } from "@/lib/security/audit";
import { createAdminSupabase } from "@/lib/supabase/admin";
import type { SettingInput } from "@/lib/validations/admin-tools";
import { fromDatabase } from "@/services/plantations/errors";
import { forgetSettings, readSettings } from "@/services/settings/read";

import { assertAdmin } from "./access";

export async function getSettingsForAdmin(viewer: CurrentUser): Promise<Settings> {
  assertAdmin(viewer);
  forgetSettings();
  return readSettings();
}

export async function saveSetting(actor: CurrentUser, input: SettingInput, headers: Headers): Promise<void> {
  assertAdmin(actor);
  const { error } = await createAdminSupabase()
    .from("app_settings")
    .upsert({ key: input.key, value: input.value, updated_by: actor.id, updated_at: new Date().toISOString() });
  if (error) throw fromDatabase(error);
  forgetSettings();
  await recordAudit({
    action: "setting.update",
    entity: "setting",
    entityId: input.key,
    actorId: actor.id,
    headers,
    metadata: { value: input.value },
  });
}
