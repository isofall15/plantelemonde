import "server-only";

// Publier, corriger et supprimer un produit. La publication et les corrections passent par la
// session de la personne : la RLS et les règles de la base s'appliquent en plus des contrôles d'ici.

import { productLimits } from "@/constants/products";
import type { CurrentUser } from "@/lib/auth/current-user";
import { processPhoto } from "@/lib/images/process";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { toE164 } from "@/lib/shops/phone";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import type { ProductCreate, ProductRequest, ProductUpdate } from "@/lib/validations/product";
import { fromDatabase } from "@/services/plantations/errors";

import { removePhotoFiles, storePhoto } from "./photos";
import { refreshPublicProducts } from "./refresh";

function columns(input: ProductRequest) {
  const whatsapp = toE164(input.dialCode, input.phone);
  if (!whatsapp) throw new AppError("VALIDATION_FAILED", { message: "numéro inexistant", fields: ["body.phone"] });
  return {
    name: input.name,
    description: input.description,
    price: input.price,
    currency: input.currency,
    category_id: input.categoryId,
    country_code: input.countryCode,
    city: input.city,
    whatsapp,
  };
}

/** La boutique est-elle à cette personne, et ouverte au public en ce moment ? */
async function assertOpenShop(userId: string, shopId: string): Promise<void> {
  const supabase = await createServerSupabase();
  const owned = await supabase.from("shops").select("id").eq("id", shopId).eq("owner_id", userId).maybeSingle();
  if (owned.error) throw fromDatabase(owned.error);
  if (!owned.data) throw new AppError("NOT_FOUND", { message: "boutique absente ou d'autrui" });

  const active = await supabase.rpc("is_shop_active", { p_shop_id: shopId });
  if (active.error) throw fromDatabase(active.error);
  if (!active.data) throw new AppError("SHOP_INACTIVE");
}

/** Un produit de cette personne, avec ses photos ; un produit supprimé n'existe plus. */
async function ownProduct(userId: string, productId: string) {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("products")
    .select(
      "id, shop_id, status, shops!inner(owner_id), " +
        "product_photos(id, position, thumbnail_path, medium_path)",
    )
    .eq("id", productId)
    // La RLS laisse lire un produit d'autrui à l'équipe : la condition sur le propriétaire reste.
    .eq("shops.owner_id", userId)
    .neq("status", "deleted")
    .maybeSingle();
  if (error) throw fromDatabase(error);
  if (!data) throw new AppError("NOT_FOUND");
  return data as unknown as {
    id: string;
    shop_id: string;
    status: "published" | "suspended" | "rejected";
    product_photos: { id: string; position: number; thumbnail_path: string; medium_path: string }[];
  };
}

export async function createProduct(
  user: CurrentUser,
  input: ProductCreate,
  photos: readonly Uint8Array[],
  headers: Headers,
): Promise<{ id: string }> {
  const values = columns(input);
  await assertOpenShop(user.id, input.shopId);
  // Une photo refusée ne laisse pas un produit à moitié publié.
  const images = await Promise.all(photos.map((photo) => processPhoto(photo)));

  const supabase = await createServerSupabase();
  const created = await supabase
    .from("products")
    .insert({ shop_id: input.shopId, ...values })
    .select("id")
    .single();
  if (created.error) throw fromDatabase(created.error);
  const { id } = created.data;

  try {
    for (const [index, image] of images.entries()) await storePhoto(user.id, id, index + 1, image);
  } catch (error) {
    await createAdminSupabase().from("products").delete().eq("id", id);
    throw error;
  }

  refreshPublicProducts();
  await recordAudit({ action: "product.created", entity: "product", entityId: id, actorId: user.id, headers });
  return { id };
}

export async function updateProduct(
  user: CurrentUser,
  id: string,
  input: ProductUpdate,
  photos: readonly Uint8Array[],
  headers: Headers,
): Promise<{ id: string }> {
  const values = columns(input);
  const product = await ownProduct(user.id, id);
  // Un produit refusé par la modération se supprime, mais ne se corrige pas.
  if (product.status === "rejected") throw new AppError("FORBIDDEN", { message: "produit refusé" });
  await assertOpenShop(user.id, product.shop_id);

  const removed = product.product_photos.filter((photo) => input.removePhotos.includes(photo.id));
  const kept = product.product_photos.filter((photo) => !input.removePhotos.includes(photo.id));
  if (kept.length + photos.length > productLimits.photos) {
    throw new AppError("VALIDATION_FAILED", { message: "trop de photos", fields: ["photo"] });
  }
  const images = await Promise.all(photos.map((photo) => processPhoto(photo)));

  const supabase = await createServerSupabase();
  const updated = await supabase.from("products").update(values).eq("id", id).select("id");
  if (updated.error) throw fromDatabase(updated.error);
  if (updated.data.length === 0) throw new AppError("NOT_FOUND");

  if (removed.length > 0) {
    const dropped = await createAdminSupabase()
      .from("product_photos")
      .delete()
      .in("id", removed.map((photo) => photo.id));
    if (dropped.error) throw fromDatabase(dropped.error);
    await removePhotoFiles(removed);
  }
  const taken = new Set(kept.map((photo) => photo.position));
  const free = Array.from({ length: productLimits.photos }, (_, index) => index + 1).filter(
    (position) => !taken.has(position),
  );
  for (const [index, image] of images.entries()) await storePhoto(user.id, id, free[index]!, image);

  refreshPublicProducts();
  await recordAudit({ action: "product.updated", entity: "product", entityId: id, actorId: user.id, headers });
  return { id };
}

/**
 * Retire un produit : ses textes, son numéro et ses photos s'effacent. Possible même quand la
 * boutique n'est plus ouverte : on retire toujours ce qu'on a mis en vente.
 */
export async function deleteProduct(user: CurrentUser, id: string, headers: Headers): Promise<void> {
  const product = await ownProduct(user.id, id);
  const deleted = await createAdminSupabase()
    .from("products")
    .update({ status: "deleted" })
    .eq("id", id)
    .eq("shop_id", product.shop_id)
    .select("id");
  if (deleted.error) throw fromDatabase(deleted.error);
  await removePhotoFiles(product.product_photos);

  refreshPublicProducts();
  await recordAudit({ action: "product.deleted", entity: "product", entityId: id, actorId: user.id, headers });
}

/** Un clic de plus vers WhatsApp. Anonyme : ni qui, ni quand, ni d'où. */
export async function countWhatsappClick(productId: string): Promise<void> {
  const { error } = await createAdminSupabase().rpc("count_whatsapp_click", { p_product_id: productId });
  if (error) throw fromDatabase(error);
}
