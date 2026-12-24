import type { ProductCard as Product } from "@/lib/products/types";

import { ProductCard } from "./product-card";

type ProductGridProps = {
  products: readonly Product[];
  /** Pour la première page seulement : sa première photo passe avant le reste. */
  priority?: boolean;
};

/**
 * La grille : une colonne sous 768 px, deux jusqu'à 1024 px, trois jusqu'à 1280 px, quatre au-delà.
 * Toutes les cartes ont la même forme de photo et, sur une ligne, la même hauteur.
 */
export function ProductGrid({ products, priority = false }: ProductGridProps) {
  return (
    <ul className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" data-product-grid>
      {products.map((product, index) => (
        <li key={product.id} tabIndex={-1} className="min-w-0 outline-offset-4" data-product-card>
          <ProductCard product={product} priority={priority && index === 0} />
        </li>
      ))}
    </ul>
  );
}
