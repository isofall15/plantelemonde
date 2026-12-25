import "server-only";

// Lectures publiques de la marketplace : clé anonyme, sans session. Ne sort d'ici que ce que la base
// montre à un visiteur : les produits publiés des boutiques ouvertes à cet instant.

import { unstable_cache } from "next/cache";
import { z } from "zod";

import { cacheTags } from "@/constants/cache-tags";
import { CATEGORY_COUNT, productLimits, type ProductSort } from "@/constants/products";
import type { Locale } from "@/i18n/locales";
import { decodeProductCursor, encodeProductCursor } from "@/lib/products/cursor";
import type { ProductCategory, ProductDetail, ProductPage } from "@/lib/products/types";
import { AppError } from "@/lib/security/errors";
import { createPublicSupabase } from "@/lib/supabase/public";
import type { ProductQuery } from "@/lib/validations/product";
import { orNullWhileBuilding } from "@/services/gallery/read";
import { fromDatabase } from "@/services/plantations/errors";
import { nameIn } from "@/services/plantations/reference-lists";

import { photoLinks, toPhoto } from "./photos";

const TIMEOUT_MS = 10_000;

/** Ce que le CDN peut garder de la liste : court, une boutique échue doit disparaître vite. */
export const productCache = { seconds: 60, staleSeconds: 120 };

// Une minute au plus : une boutique échue disparaît sans qu'aucune tâche n'ait tourné. Un abonnement,
// une fermeture ou une suspension de boutique revalident l'étiquette des boutiques.
const cache = { tags: [cacheTags.products, cacheTags.shops], revalidate: 60 };

const photoSchema = z.object({
  thumbnail: z.string(),
  medium: z.string(),
  width: z.number(),
  height: z.number(),
  color: z.string(),
});

const cardSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  price: z.coerce.number(),
  currency: z.string(),
  category_id: z.number(),
  country_code: z.string(),
  city: z.string(),
  shop_id: z.uuid(),
  shop_name: z.string(),
});

const pageSchema = z.object({
  items: z.array(cardSchema.extend({ photo: photoSchema.nullable(), key_value: z.string() })),
  more: z.boolean(),
});

function toCardFields(row: z.output<typeof cardSchema>) {
  return {
    id: row.id,
    name: row.name,
    price: row.price,
    currency: row.currency,
    categoryId: row.category_id,
    countryCode: row.country_code,
    city: row.city,
    shopId: row.shop_id,
    shopName: row.shop_name,
  };
}

const photoOf = (photo: z.output<typeof photoSchema>, publicUrl: (path: string) => string) =>
  toPhoto(
    {
      thumbnail_path: photo.thumbnail,
      medium_path: photo.medium,
      width: photo.width,
      height: photo.height,
      dominant_color: photo.color,
    },
    publicUrl,
  );

export type ProductListFilters = Omit<ProductQuery, "cursor"> & { shop?: string };

/** Une page de la liste, filtrée et triée. `cursor` est celui rendu par la page précédente. */
export async function readProductPage(
  filters: ProductListFilters = {},
  cursor?: string,
  size: number = productLimits.pageSize,
): Promise<ProductPage> {
  const sort: ProductSort = filters.sort ?? "new";
  const after = cursor === undefined ? null : decodeProductCursor(sort, cursor);
  if (cursor !== undefined && !after) throw new AppError("VALIDATION_FAILED", { fields: ["query.cursor"] });

  const { data, error } = await createPublicSupabase()
    // Sans les clés vides : `undefined` disparaît du JSON, et la base ne voit que des filtres posés.
    .rpc("product_page", {
      filters: { ...filters },
      page_size: size,
      ...(after ? { after_value: after.value, after_id: after.id } : {}),
    })
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) throw fromDatabase(error);

  const result = pageSchema.safeParse(data);
  if (!result.success) throw new AppError("INTERNAL", { cause: result.error });

  const publicUrl = photoLinks();
  const last = result.data.items.at(-1);
  return {
    items: result.data.items.map((row) => ({
      ...toCardFields(row),
      photo: row.photo ? photoOf(row.photo, publicUrl) : null,
    })),
    nextCursor: result.data.more && last ? encodeProductCursor(sort, last.key_value, last.id) : null,
  };
}

const readCachedPage = unstable_cache(
  (filters: ProductListFilters, size: number) => readProductPage(filters, undefined, size),
  ["products:page"],
  cache,
);

/** La première page sans filtre, pour la page préparée à l'avance ; `null` si la base manquait au build. */
export function getFirstProducts(): Promise<ProductPage | null> {
  return orNullWhileBuilding(() => readCachedPage({}, productLimits.pageSize));
}

/** Les produits d'une boutique, pour sa page publique : quinze au plus, donc une seule page. */
export function getShopProducts(shopId: string): Promise<ProductPage | null> {
  return orNullWhileBuilding(() => readCachedPage({ shop: shopId }, productLimits.perShop));
}

async function readCategories(locale: Locale): Promise<ProductCategory[]> {
  const { data, error } = await createPublicSupabase()
    .from("product_categories")
    .select("id, names, active")
    .order("id")
    .limit(CATEGORY_COUNT);
  if (error) throw fromDatabase(error);
  return data.map((row) => ({
    id: row.id,
    name: nameIn(row.names, locale),
    ...(row.active === false ? { closed: true } : {}),
  }));
}

const readCachedCategories = unstable_cache(readCategories, ["products:categories"], {
  tags: [cacheTags.products],
  revalidate: 3600,
});

/** Les seize catégories, dans l'ordre du référentiel. Vide si la base manquait au build. */
export async function listCategories(locale: Locale): Promise<ProductCategory[]> {
  return (await orNullWhileBuilding(() => readCachedCategories(locale))) ?? [];
}

const detailSchema = cardSchema.extend({
  description: z.string(),
  whatsapp: z.string(),
  created_at: z.string(),
  photos: z.array(photoSchema),
});

async function readProduct(id: string): Promise<ProductDetail | null> {
  const { data, error } = await createPublicSupabase()
    .from("public_products")
    .select(
      "id, shop_id, shop_name, name, price, currency, description, category_id, country_code, city, whatsapp, created_at, photos",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw fromDatabase(error);
  if (!data) return null;
  const result = detailSchema.safeParse(data);
  if (!result.success) throw new AppError("INTERNAL", { cause: result.error });

  const publicUrl = photoLinks();
  return {
    ...toCardFields(result.data),
    description: result.data.description,
    whatsapp: result.data.whatsapp,
    createdAt: result.data.created_at,
    photos: result.data.photos.map((photo) => photoOf(photo, publicUrl)),
  };
}

const readCachedProduct = unstable_cache(readProduct, ["products:public"], cache);

/** Le produit tel que le public le voit, ou `null` : inconnu, retiré, ou boutique fermée au public. */
export function getPublicProduct(id: string): Promise<ProductDetail | null> {
  return orNullWhileBuilding(() => readCachedProduct(id));
}
