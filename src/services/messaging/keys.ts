import "server-only";

// La clé de chacun : la publique, et la privée chiffrée par le code de secours. Le serveur ne voit
// jamais le code ni la clé privée en clair.

import type { CurrentUser } from "@/lib/auth/current-user";
import { importPublicKey } from "@/lib/messaging/crypto";
import type { OwnKey } from "@/lib/messaging/types";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import type { MessagingKeyBody } from "@/lib/validations/messaging";

import { assertMessagingEnabled, fromMessagingDatabase } from "./errors";

/** Lue avec la session de la personne : la base ne lui ouvre que la sienne. */
export async function readOwnKey(user: CurrentUser): Promise<OwnKey | null> {
  assertMessagingEnabled();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("messaging_vaults")
    .select("key_id, wrapped_key, salt, iv, iterations, confirmed_at, messaging_keys!inner(public_key)")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw fromMessagingDatabase(error);
  if (!data) return null;
  return {
    keyId: data.key_id,
    publicKey: data.messaging_keys.public_key,
    vault: { wrappedKey: data.wrapped_key, salt: data.salt, iv: data.iv, iterations: data.iterations },
    confirmed: data.confirmed_at !== null,
  };
}

export async function saveKey(user: CurrentUser, body: MessagingKeyBody, headers: Headers): Promise<void> {
  assertMessagingEnabled();
  // Une clé qui n'est pas un point de la courbe empêcherait les autres d'écrire.
  await importPublicKey(body.public_key).catch(() => {
    throw new AppError("VALIDATION_FAILED", { fields: ["body.public_key"] });
  });
  const { error } = await createAdminSupabase().rpc("set_messaging_key", {
    p_actor_id: user.id,
    p_key_id: body.key_id,
    p_public_key: body.public_key,
    p_wrapped_key: body.wrapped_key,
    p_salt: body.salt,
    p_iv: body.iv,
    p_iterations: body.iterations,
    p_replace: body.replace,
  });
  if (error) throw fromMessagingDatabase(error);
  await recordAudit({
    action: body.replace ? "messaging.key_replaced" : "messaging.key_created",
    entity: "messaging_key",
    entityId: body.key_id,
    actorId: user.id,
    headers,
  });
}

/** La personne a gardé son code de secours. */
export async function confirmKey(user: CurrentUser, keyId: string): Promise<void> {
  assertMessagingEnabled();
  const { data, error } = await createAdminSupabase().rpc("confirm_messaging_key", {
    p_actor_id: user.id,
    p_key_id: keyId,
  });
  if (error) throw fromMessagingDatabase(error);
  if (!data) throw new AppError("NOT_FOUND");
}
