// Noms des buckets publics de Supabase Storage. Dans un fichier à part pour que les pages
// publiques les lisent sans charger les services d'écriture (traitement d'image, clé Service Role).

/** Photos des arbres approuvés. */
export const PUBLIC_BUCKET = "plantation-public";

/** Photos de profil. */
export const AVATAR_BUCKET = "avatars";

/** Logos des partenaires. */
export const PARTNER_LOGO_BUCKET = "partner-logos";

/** Logos des boutiques. */
export const SHOP_LOGO_BUCKET = "shop-logos";

/** Photos des produits de la marketplace. */
export const PRODUCT_PHOTO_BUCKET = "product-photos";
