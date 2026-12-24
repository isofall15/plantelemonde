// Données structurées Schema.org d'une fiche produit : le produit et son offre.

import type { ProductDetail } from "./types";

export { serializeStructuredData } from "@/lib/seo/structured-data";

export function productData(product: ProductDetail, { url, category }: { url: string; category: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description,
    url,
    ...(category ? { category } : {}),
    ...(product.photos.length > 0 ? { image: product.photos.map((photo) => photo.medium.src) } : {}),
    offers: {
      "@type": "Offer",
      url,
      price: String(product.price),
      priceCurrency: product.currency,
      availability: "https://schema.org/InStock",
      seller: { "@type": "Organization", name: product.shopName },
    },
  };
}
