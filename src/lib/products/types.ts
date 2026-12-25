// Ce que la marketplace montre d'un produit. Rien d'autre ne quitte le serveur.

import type { CardPhoto } from "@/lib/gallery/types";

/** `closed` : fermée par l'administration, elle ne se choisit plus ; ses produits la gardent. */
export type ProductCategory = { id: number; name: string; closed?: boolean };

export type ProductCard = {
  id: string;
  name: string;
  price: number;
  currency: string;
  categoryId: number;
  countryCode: string;
  city: string;
  shopId: string;
  shopName: string;
  /** La première photo, ou `null` : le produit n'en a pas. */
  photo: CardPhoto | null;
};

export type ProductPage = {
  items: ProductCard[];
  /** À renvoyer dans `cursor` pour la page suivante ; `null` sur la dernière. */
  nextCursor: string | null;
};

export type ProductDetail = Omit<ProductCard, "photo"> & {
  description: string;
  /** Format E.164. */
  whatsapp: string;
  createdAt: string;
  photos: CardPhoto[];
};
