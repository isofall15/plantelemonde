import "server-only";

// Les boutiques et les produits vus par l'équipe. Aucune donnée financière ici : la modération y a
// accès. Abonnements et paiements sont dans les finances, réservées aux administrateurs.

import { adminLimits } from "@/constants/limits";
import { PRODUCT_PHOTO_BUCKET } from "@/constants/storage";
import type { Locale } from "@/i18n/locales";
import type { CurrentUser } from "@/lib/auth/current-user";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { afterCursor } from "@/services/plantations/cursor";
import { fromDatabase } from "@/services/plantations/errors";
import { namesFor } from "@/services/plantations/names";
import { removePhotoFiles } from "@/services/products/photos";
import { refreshPublicProducts } from "@/services/products/refresh";
import { refreshPublicShops } from "@/services/shops/refresh";

import { assertAdmin, assertStaff } from "./access";
import { pageOf, readCursor, type Page } from "./list";

export type ShopStatus = "draft" | "active" | "suspended" | "closed";

export type AdminShop = {
  id: string;
  name: string;
  city: string;
  country: string;
  address: string;
  phone: string | null;
  description: string;
  status: ShopStatus;
  moderated: boolean;
  verified: boolean;
  owner: string | null;
  createdAt: string;
};

export async function listShops(
  viewer: CurrentUser,
  search: { etat?: ShopStatus | undefined; suite?: string | undefined },
  locale: Locale,
): Promise<Page<AdminShop>> {
  assertStaff(viewer);
  const supabase = await createServerSupabase();
  let query = supabase
    .from("shops")
    .select(
      "id, name, city, country_code, address, phone, description, status, suspension_reason, verified_at, created_at, owner:profiles!shops_owner_id_fkey(first_name, last_name)",
    );
  if (search.etat) query = query.eq("status", search.etat);
  const cursor = readCursor(search.suite);
  if (cursor) query = query.or(afterCursor("created_at", cursor, false));
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(adminLimits.pageSize + 1);
  if (error) throw fromDatabase(error);

  const names = await namesFor(data, locale);
  return pageOf(
    data,
    adminLimits.pageSize,
    (row) => [row.created_at, row.id],
    (row) => ({
      id: row.id,
      name: row.name,
      city: row.city,
      country: names.countries.get(row.country_code)?.name ?? row.country_code,
      address: row.address,
      phone: row.phone,
      description: row.description,
      status: row.status,
      moderated: row.suspension_reason === "moderation",
      verified: row.verified_at !== null,
      owner: row.owner ? [row.owner.first_name, row.owner.last_name].filter(Boolean).join(" ") || null : null,
      createdAt: row.created_at,
    }),
  );
}

function refreshShops() {
  refreshPublicShops();
  refreshPublicProducts();
}

export async function moderateShop(
  actor: CurrentUser,
  input: { id: string; suspend: boolean; reason: string },
  headers: Headers,
): Promise<void> {
  assertStaff(actor);
  const { error } = await createAdminSupabase().rpc("moderate_shop", {
    p_actor_id: actor.id,
    p_shop_id: input.id,
    p_suspend: input.suspend,
  });
  if (error) throw fromDatabase(error);
  refreshShops();
  await recordAudit({
    action: input.suspend ? "shop.suspend" : "shop.restore",
    entity: "shop",
    entityId: input.id,
    actorId: actor.id,
    headers,
    metadata: { reason: input.reason },
  });
}

export async function verifyShop(
  actor: CurrentUser,
  input: { id: string; verified: boolean },
  headers: Headers,
): Promise<void> {
  assertAdmin(actor);
  let change = createAdminSupabase()
    .from("shops")
    .update(
      input.verified
        ? { verified_at: new Date().toISOString(), verified_by: actor.id }
        : { verified_at: null, verified_by: null },
    )
    .eq("id", input.id)
    .neq("status", "closed");
  change = input.verified ? change.is("verified_at", null) : change.not("verified_at", "is", null);
  const { data, error } = await change.select("id");
  if (error) throw fromDatabase(error);
  if (data.length === 0) throw new AppError("CONFLICT");
  refreshShops();
  await recordAudit({
    action: input.verified ? "shop.verify" : "shop.unverify",
    entity: "shop",
    entityId: input.id,
    actorId: actor.id,
    headers,
  });
}

export type ProductStatus = "published" | "suspended" | "rejected";

export type AdminProduct = {
  id: string;
  name: string;
  description: string;
  shop: string;
  city: string;
  status: ProductStatus;
  photoUrl: string | null;
  createdAt: string;
};

export async function listProductsForReview(
  viewer: CurrentUser,
  search: { etat: ProductStatus; suite?: string | undefined },
): Promise<Page<AdminProduct>> {
  assertStaff(viewer);
  const supabase = await createServerSupabase();
  let query = supabase
    .from("products")
    .select(
      "id, name, description, city, status, created_at, shops!inner(name), product_photos(position, thumbnail_path)",
    )
    .eq("status", search.etat);
  const cursor = readCursor(search.suite);
  if (cursor) query = query.or(afterCursor("created_at", cursor, false));
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(adminLimits.pageSize + 1);
  if (error) throw fromDatabase(error);

  const storage = createAdminSupabase().storage.from(PRODUCT_PHOTO_BUCKET);
  return pageOf(
    data,
    adminLimits.pageSize,
    (row) => [row.created_at, row.id],
    (row) => {
      const photo = [...row.product_photos].sort((a, b) => a.position - b.position)[0];
      return {
        id: row.id,
        name: row.name,
        description: row.description,
        shop: row.shops.name,
        city: row.city,
        status: row.status as ProductStatus,
        photoUrl: photo ? storage.getPublicUrl(photo.thumbnail_path).data.publicUrl : null,
        createdAt: row.created_at,
      };
    },
  );
}

export async function moderateProduct(
  actor: CurrentUser,
  input: { id: string; suspend: boolean; reason: string },
  headers: Headers,
): Promise<void> {
  assertStaff(actor);
  const { error } = await createAdminSupabase().rpc("moderate_product", {
    p_actor_id: actor.id,
    p_product_id: input.id,
    p_suspend: input.suspend,
  });
  if (error) throw fromDatabase(error);
  refreshPublicProducts();
  await recordAudit({
    action: input.suspend ? "product.suspend" : "product.restore",
    entity: "product",
    entityId: input.id,
    actorId: actor.id,
    headers,
    metadata: { reason: input.reason },
  });
}

/** Retire un produit non conforme, et efface ses photos. */
export async function rejectProduct(
  actor: CurrentUser,
  input: { id: string; reason: string },
  headers: Headers,
): Promise<void> {
  assertStaff(actor);
  const admin = createAdminSupabase();
  const { error } = await admin.rpc("reject_product", { p_actor_id: actor.id, p_product_id: input.id });
  if (error) throw fromDatabase(error);

  const photos = await admin.from("product_photos").select("thumbnail_path, medium_path").eq("product_id", input.id).limit(10);
  if (photos.error) throw fromDatabase(photos.error);
  await removePhotoFiles(photos.data);
  const dropped = await admin.from("product_photos").delete().eq("product_id", input.id);
  if (dropped.error) throw fromDatabase(dropped.error);

  refreshPublicProducts();
  await recordAudit({
    action: "product.reject",
    entity: "product",
    entityId: input.id,
    actorId: actor.id,
    headers,
    metadata: { reason: input.reason },
  });
}
