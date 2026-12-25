/**
 * Les produits de la marketplace. Le navigateur s'en sert pour prévenir ; le serveur et la base font
 * respecter les limites (migration « produits »).
 */
export const productLimits = {
  /** Produits actifs par boutique (déclencheur private.products_derive). */
  perShop: 15,
  /** Photos par produit (déclencheur private.product_photos_limit). */
  photos: 2,
  nameMin: 2,
  nameMax: 80,
  descriptionMax: 1000,
  cityMax: 120,
  /** La colonne est un numeric(12,2). */
  priceMax: 9_999_999_999,
  /** Lettres cherchées à la fois dans la liste. */
  searchMax: 80,
  /** Produits par page de la liste publique. */
  pageSize: 24,
} as const;

/**
 * Les devises proposées (ISO 4217) et, pour chacune, les décimales admises à la saisie. La base a la
 * même liste ; un essai les compare.
 */
export const productCurrencies = {
  XOF: 0,
  XAF: 0,
  EUR: 2,
  USD: 2,
  GBP: 2,
  CHF: 2,
  CAD: 2,
  MAD: 2,
  DZD: 2,
  TND: 2,
  MRU: 2,
  GMD: 2,
  GNF: 0,
  NGN: 2,
  GHS: 2,
  CVE: 0,
  KES: 2,
  ZAR: 2,
  RWF: 0,
  CDF: 2,
  MGA: 0,
} as const;

export type ProductCurrency = keyof typeof productCurrencies;

export const currencyCodes = Object.keys(productCurrencies) as ProductCurrency[];

/** La monnaie du plus grand nombre : proposée d'abord, et celle du tri et du filtre par prix. */
export const DEFAULT_CURRENCY: ProductCurrency = "XOF";

export const productSorts = ["new", "old", "price_asc", "price_desc"] as const;

export type ProductSort = (typeof productSorts)[number];

/** Les catégories portent les identifiants de 1 à 16, dans l'ordre du cahier des charges. */
export const CATEGORY_COUNT = 16;

/** La grille : une colonne sur téléphone, puis deux, trois et quatre. */
// Sur téléphone, la largeur annoncée est plus petite que l'image, comme pour la galerie
// (`cardImageSizes`) : le navigateur prend la photo de 480 px au lieu de celle de 960 px.
export const productImageSizes = "(min-width: 80rem) 18rem, (min-width: 64rem) 30vw, (min-width: 48rem) 45vw, 150px";
/** Les photos de la fiche d'un produit. */
export const productSheetImageSizes = "(min-width: 48rem) 36rem, 150px";
