import "server-only";

// L'espace du vendeur : les produits de sa boutique, lus avec sa session, et ce qu'ils ont suscité.

import { DEFAULT_CURRENCY, productLimits, type ProductCurrency } from "@/constants/products";
import type { CardPhoto } from "@/lib/gallery/types";
import { dialCodeOf, splitPhone } from "@/lib/shops/phone";
import { createServerSupabase } from "@/lib/supabase/server";
import type { ProductFormValues } from "@/lib/validations/product";
import { fromDatabase } from "@/services/plantations/errors";
import { DEFAULT_DIAL_CODE } from "@/services/shops/form";
import type { MyShop } from "@/services/shops/read";
import type { Database } from "@/types/supabase";

import { photoLinks, toPhoto, type PhotoColumns } from "./photos";

export type ProductStatus = Exclude<Database["public"]["Enums"]["product_status"], "deleted">;

export type OwnProduct = {
  id: string;
  name: string;
  price: number;
  currency: string;
  status: ProductStatus;
  photo: CardPhoto | null;
  /** Conversations ouvertes à propos de ce produit. */
  conversations: number;
  /** Clics sur « Contacter par WhatsApp », comptés sans savoir de qui. */
  whatsappClicks: number;
};

type PhotoRow = PhotoColumns & { id: string; position: number };

const photoColumns = "product_photos(id, position, thumbnail_path, medium_path, width, height, dominant_color)";

/** Des produits refusés peuvent s'ajouter aux quinze actifs : la liste reste bornée. */
const LIST_LIMIT = productLimits.perShop * 4;

export async function listOwnProducts(shopId: string): Promise<OwnProduct[]> {
  const supabase = await createServerSupabase();
  const [products, interactions] = await Promise.all([
    supabase
      .from("products")
      .select(`id, name, price, currency, status, ${photoColumns}`)
      .eq("shop_id", shopId)
      .neq("status", "deleted")
      .order("created_at", { ascending: false })
      .limit(LIST_LIMIT),
    supabase.rpc("product_interactions", { p_shop_id: shopId }),
  ]);
  if (products.error) throw fromDatabase(products.error);
  if (interactions.error) throw fromDatabase(interactions.error);

  const counts = new Map(interactions.data.map((row) => [row.product_id, row]));
  const publicUrl = photoLinks();
  const rows = products.data as unknown as {
    id: string;
    name: string;
    price: number;
    currency: string;
    status: ProductStatus;
    product_photos: PhotoRow[];
  }[];
  return rows.map((row) => {
    const [first] = [...row.product_photos].sort((left, right) => left.position - right.position);
    return {
      id: row.id,
      name: row.name,
      price: Number(row.price),
      currency: row.currency,
      status: row.status,
      photo: first ? toPhoto(first, publicUrl) : null,
      conversations: counts.get(row.id)?.conversations ?? 0,
      whatsappClicks: counts.get(row.id)?.whatsapp_clicks ?? 0,
    };
  });
}

/** Les produits qui comptent dans la limite de quinze. */
export const activeCount = (products: readonly OwnProduct[]) =>
  products.filter((product) => product.status !== "rejected").length;

export type EditableProduct = {
  id: string;
  shopId: string;
  status: ProductStatus;
  values: ProductFormValues;
  photos: { id: string; photo: CardPhoto }[];
};

/** Un produit de cette boutique, prêt pour le formulaire de correction, ou `null`. */
export async function readOwnProduct(shopId: string, productId: string): Promise<EditableProduct | null> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("products")
    .select(
      "id, shop_id, name, description, price, currency, category_id, country_code, city, whatsapp, status, " +
        photoColumns,
    )
    .eq("id", productId)
    .eq("shop_id", shopId)
    .neq("status", "deleted")
    .maybeSingle();
  if (error) throw fromDatabase(error);
  if (!data) return null;

  const row = data as unknown as Database["public"]["Tables"]["products"]["Row"] & { product_photos: PhotoRow[] };
  const phone = row.whatsapp ? splitPhone(row.whatsapp) : null;
  const publicUrl = photoLinks();
  return {
    id: row.id,
    shopId: row.shop_id,
    status: row.status as ProductStatus,
    photos: [...row.product_photos]
      .sort((left, right) => left.position - right.position)
      .map((photo) => ({ id: photo.id, photo: toPhoto(photo, publicUrl) })),
    values: {
      name: row.name,
      description: row.description,
      price: String(Number(row.price)),
      currency: row.currency as ProductCurrency,
      categoryId: String(row.category_id),
      countryCode: row.country_code,
      city: row.city,
      dialCode: phone?.dialCode ?? dialCodeOf(row.country_code) ?? DEFAULT_DIAL_CODE,
      phone: phone?.local ?? "",
    },
  };
}

/** Le formulaire vide d'une boutique : son pays, sa ville et son numéro sont déjà écrits. */
export function newProductValues(shop: MyShop): ProductFormValues {
  const phone = shop.phone ? splitPhone(shop.phone) : null;
  return {
    name: "",
    description: "",
    price: "",
    currency: DEFAULT_CURRENCY,
    categoryId: "",
    countryCode: shop.countryCode,
    city: shop.city,
    dialCode: phone?.dialCode ?? dialCodeOf(shop.countryCode) ?? DEFAULT_DIAL_CODE,
    phone: phone?.local ?? "",
  };
}
