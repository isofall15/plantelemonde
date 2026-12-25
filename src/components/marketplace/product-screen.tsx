import { ArrowLeft, MapPin, Sprout, Store, Tag } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";

import { ClientMessages } from "@/components/layout/client-messages";
import { MediaFrame } from "@/components/ui/media-frame";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { productSheetImageSizes } from "@/constants/products";
import { Link } from "@/i18n/navigation";
import { photoVariants } from "@/lib/gallery/images";
import { formatPrice } from "@/lib/products/price";
import type { ProductDetail } from "@/lib/products/types";
import { countryName } from "@/lib/utils/format";

import { ContactButtons } from "./contact-buttons";

type ProductScreenProps = {
  product: ProductDetail;
  /** Le nom de sa catégorie dans la langue de la page. */
  category: string;
  /** Données structurées, déjà sérialisées et rendues sûres pour une balise `<script>`. */
  structuredData: string;
};


/** La fiche publique d'un produit : ses photos, son prix, sa description et de quoi joindre le vendeur. */
export async function ProductScreen({ product, category, structuredData }: ProductScreenProps) {
  const t = await getTranslations("marketplace.product");
  const locale = await getLocale();
  const place = `${product.city}, ${countryName(product.countryCode, locale)}`;

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="container-page flex flex-1 flex-col items-center gap-6 py-8 outline-none motion-safe:animate-rise"
      >
        <Link href="/marketplace" className="inline-flex min-h-12 items-center gap-2 self-start text-button">
          <ArrowLeft aria-hidden className="size-5 rtl:rotate-180" />
          {t("back")}
        </Link>

        <article className="flex w-full max-w-2xl flex-col gap-4 rounded-lg border border-border bg-surface p-4 shadow-card md:p-6" data-product>
          {product.photos.length === 0 ? (
            <div aria-hidden className="flex aspect-4/3 w-full items-center justify-center rounded-lg border border-border bg-primary-soft text-primary">
              <Sprout className="size-16" />
            </div>
          ) : (
            <ul className={product.photos.length > 1 ? "grid gap-3 md:grid-cols-2" : "grid gap-3"} data-product-photos>
              {product.photos.map((photo, index) => (
                <li key={photo.medium.src}>
                  <MediaFrame
                    src={photo.thumbnail.src}
                    variants={photoVariants(photo)}
                    sizes={productSheetImageSizes}
                    alt={t("photo", { name: product.name, number: index + 1 })}
                    ratio="4/3"
                    width={photo.width}
                    height={photo.height}
                    priority={index === 0}
                    placeholderColor={photo.color}
                  />
                </li>
              ))}
            </ul>
          )}

          <h1 className="text-h2 break-words">{product.name}</h1>
          <p className="text-h2 text-primary" data-product-price>
            {formatPrice(product.price, product.currency, locale)}
          </p>
          <ul className="flex flex-col gap-2 text-body text-gray">
            {category && (
              <li className="flex items-start gap-2">
                <Tag aria-hidden className="mt-0.5 size-5 shrink-0" />
                <span className="sr-only">{t("category")}</span>
                <span className="min-w-0 break-words">{category}</span>
              </li>
            )}
            <li className="flex items-start gap-2">
              <MapPin aria-hidden className="mt-0.5 size-5 shrink-0" />
              <span className="sr-only">{t("location")}</span>
              <span className="min-w-0 break-words">{place}</span>
            </li>
          </ul>
          <p className="text-body break-words whitespace-pre-line">{product.description}</p>
          <p>
            <Link
              href={{ pathname: "/boutique/[id]", params: { id: product.shopId } }}
              prefetch={false}
              className="inline-flex min-h-12 items-center gap-2 text-button break-words"
              data-product-shop
            >
              <Store aria-hidden className="size-5 shrink-0" />
              {t("shop", { shop: product.shopName })}
            </Link>
          </p>

          <ClientMessages
            namespaces={[
              "marketplace.contact",
              "messaging.anonymous",
              "messaging.new",
              "messaging.input",
              "messaging.errors",
              "social.report",
              "social.errors",
              "social.login",
              "social.loginPrompt",
            ]}
          >
            <ContactButtons
              productId={product.id}
              productName={product.name}
              shopName={product.shopName}
              whatsapp={product.whatsapp}
            />
          </ClientMessages>
        </article>
      </main>
      {/* React échapperait le JSON en entités HTML : `structuredData` est déjà sûr (serializeStructuredData). */}
      {/* eslint-disable-next-line react/no-danger */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData }} />
    </div>
  );
}
