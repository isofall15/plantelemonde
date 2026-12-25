import "server-only";

// Ouvrir, corriger et fermer une boutique. La création et les corrections passent par la session
// de la personne : la RLS et les règles de la base s'appliquent en plus des contrôles d'ici.

import type { CurrentUser } from "@/lib/auth/current-user";
import { processLogo } from "@/lib/images/process";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { toE164 } from "@/lib/shops/phone";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import type { ShopRequest } from "@/lib/validations/shop";
import { fromDatabase } from "@/services/plantations/errors";
import { removePhotoFiles, shopPhotoFiles } from "@/services/products/photos";
import { refreshPublicProducts } from "@/services/products/refresh";

import { dropLogo, storeLogo } from "./logo";
import { refreshPublicShops } from "./refresh";
import { assertOpen } from "@/services/settings/read";

function columns(input: ShopRequest) {
  const phone = toE164(input.dialCode, input.phone);
  if (!phone) throw new AppError("VALIDATION_FAILED", { message: "numéro inexistant", fields: ["body.phone"] });
  return {
    name: input.name,
    address: input.address,
    country_code: input.countryCode,
    city: input.city,
    phone,
    description: input.description,
  };
}

/** Une boutique neuve est un brouillon : elle ouvre au public quand son abonnement est payé. */
export async function createShop(
  user: CurrentUser,
  input: ShopRequest,
  logo: Uint8Array | null | undefined,
  headers: Headers,
): Promise<{ id: string }> {
  const values = columns(input);
  await assertOpen("shops.open");
  const supabase = await createServerSupabase();

  const opening = await supabase.rpc("can_open_shop", { p_user_id: user.id });
  if (opening.error) throw fromDatabase(opening.error);
  if (!opening.data) throw new AppError("TREE_REQUIRED");

  // Un logo refusé ne laisse pas une boutique à moitié créée.
  const image = logo ? await processLogo(logo) : null;

  const created = await supabase.from("shops").insert({ owner_id: user.id, ...values }).select("id").single();
  if (created.error) throw fromDatabase(created.error);
  const { id } = created.data;
  if (image) {
    try {
      await storeLogo(user.id, id, image);
    } catch (error) {
      // Pas de boutique à moitié créée : un second essai serait refusé, la ville étant prise.
      await createAdminSupabase().from("shops").delete().eq("id", id).eq("owner_id", user.id);
      throw error;
    }
  }

  await recordAudit({ action: "shop.created", entity: "shop", entityId: id, actorId: user.id, headers });
  return { id };
}

export async function updateShop(
  user: CurrentUser,
  id: string,
  input: ShopRequest,
  logo: Uint8Array | null | undefined,
  headers: Headers,
): Promise<{ id: string }> {
  const values = columns(input);
  const image = logo ? await processLogo(logo) : null;

  const supabase = await createServerSupabase();
  // La RLS laisse lire une boutique d'autrui à l'équipe : la condition sur le propriétaire reste.
  const updated = await supabase.from("shops").update(values).eq("id", id).eq("owner_id", user.id).select("id");
  if (updated.error) throw fromDatabase(updated.error);
  if (updated.data.length === 0) throw new AppError("NOT_FOUND");
  if (image) await storeLogo(user.id, id, image);

  refreshPublicShops();
  await recordAudit({ action: "shop.updated", entity: "shop", entityId: id, actorId: user.id, headers });
  return { id };
}

/**
 * Ferme définitivement une boutique. Une boutique suspendue par la modération ne se ferme pas :
 * sa fiche reste sous les yeux de l'équipe.
 */
export async function closeShop(user: CurrentUser, id: string, headers: Headers): Promise<void> {
  // La fermeture retire les produits de la base : les chemins de leurs photos se relèvent avant.
  const photos = await shopPhotoFiles(id);
  const closed = await createAdminSupabase()
    .from("shops")
    .update({ status: "closed", suspension_reason: null })
    .eq("id", id)
    .eq("owner_id", user.id)
    .neq("status", "closed")
    .or("suspension_reason.is.null,suspension_reason.neq.moderation")
    .select("id");
  if (closed.error) throw fromDatabase(closed.error);
  if (closed.data.length === 0) throw new AppError("NOT_FOUND", { message: "aucune boutique à fermer" });

  await removePhotoFiles(photos);
  await dropLogo(id);
  refreshPublicShops();
  refreshPublicProducts();
  await recordAudit({ action: "shop.closed", entity: "shop", entityId: id, actorId: user.id, headers });
}
