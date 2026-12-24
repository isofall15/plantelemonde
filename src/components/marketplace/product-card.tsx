import { MapPin, Sprout, Store } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { MediaFrame } from "@/components/ui/media-frame";
import { productImageSizes } from "@/constants/products";
import { Link } from "@/i18n/navigation";
import { photoVariants } from "@/lib/gallery/images";
import { formatPrice } from "@/lib/products/price";
import type { ProductCard as Product } from "@/lib/products/types";
import { countryName } from "@/lib/utils/format";

type ProductCardProps = {
  product: Product;
  /** La première photo de la page : chargée tout de suite, les autres au défilement. */
  priority?: boolean;
};

/**
 * Un produit dans une grille : sa photo (toujours 4/3), son nom, son prix, son lieu et sa boutique.
 * Toute la carte mène à sa fiche, par le lien posé sur son nom.
 */
export function ProductCard({ product, priority = false }: ProductCardProps) {
  const t = useTranslations("marketplace.card");
  const locale = useLocale();
  const place = `${product.city}, ${countryName(product.countryCode, locale)}`;

  return (
    <article className="relative flex h-full flex-col overflow-hidden rounded-lg border border-border bg-surface text-dark shadow-card">
      {product.photo ? (
        <MediaFrame
          src={product.photo.thumbnail.src}
          variants={photoVariants(product.photo)}
          sizes={productImageSizes}
          alt={t("photo", { name: product.name })}
          ratio="4/3"
          width={product.photo.width}
          height={product.photo.height}
          priority={priority}
          placeholderColor={product.photo.color}
          className="rounded-none border-0 border-b border-border"
        />
      ) : (
        <div aria-hidden className="flex aspect-4/3 w-full items-center justify-center border-b border-border bg-primary-soft text-primary">
          <Sprout className="size-12" />
        </div>
      )}
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="text-button break-words">
          <Link
            href={{ pathname: "/marketplace/[id]", params: { id: product.id } }}
            prefetch={false}
            className="text-dark no-underline after:absolute after:inset-0 hover:text-primary"
          >
            {product.name}
          </Link>
        </h3>
        <p className="text-h3 text-primary">{formatPrice(product.price, product.currency, locale)}</p>
        <p className="mt-auto flex items-start gap-2 text-caption text-gray">
          <MapPin aria-hidden className="mt-0.5 size-5 shrink-0" />
          <span className="min-w-0 break-words">{place}</span>
        </p>
        <p className="flex items-start gap-2 text-caption text-gray">
          <Store aria-hidden className="mt-0.5 size-5 shrink-0" />
          <span className="min-w-0 break-words">{product.shopName}</span>
        </p>
      </div>
    </article>
  );
}
