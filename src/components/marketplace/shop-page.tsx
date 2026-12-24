import { MapPin, MessageCircle, Phone, Sprout, Store } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MediaFrame } from "@/components/ui/media-frame";
import { shopLimits } from "@/constants/shops";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import type { ProductCard } from "@/lib/products/types";
import { telUrl, whatsappUrl } from "@/lib/shops/contact";
import { countryName } from "@/lib/utils/format";
import type { PublicShop } from "@/services/shops/read";

import { ProductGrid } from "./product-grid";

type ShopPageProps = {
  shop: PublicShop;
  /** Ses produits en vente ; `null` si la base était injoignable au build. */
  products?: readonly ProductCard[] | null;
  /** « Contacter par chat », quand la messagerie est ouverte. */
  chat?: ReactNode;
};

/** La page publique d'une boutique ouverte : comment la joindre, puis ce qu'elle vend. */
export function ShopPage({ shop, products, chat }: ShopPageProps) {
  const t = useTranslations("marketplace.shop");
  const locale = useLocale();
  const call = telUrl(shop.phone);
  const whatsapp = whatsappUrl(shop.phone, t("whatsappMessage", { shop: shop.name }));
  const town = `${shop.city}, ${countryName(shop.countryCode, locale)}`;

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="container-page flex flex-1 flex-col items-center gap-6 py-8 outline-none motion-safe:animate-rise"
      >
        <article className="flex w-full max-w-2xl flex-col items-center gap-4 rounded-lg border border-border bg-surface p-4 text-center shadow-card md:p-6">
          {shop.logo ? (
            <MediaFrame
              src={shop.logo}
              alt={t("logoAlt", { shop: shop.name })}
              ratio="1/1"
              width={shopLimits.logoSize}
              height={shopLimits.logoSize}
              fit="contain"
              priority
              className="max-w-40 bg-surface"
            />
          ) : (
            <span className="flex size-32 items-center justify-center rounded-full bg-primary-soft text-primary">
              <Store aria-hidden className="size-16" />
            </span>
          )}
          <h1 className="text-h2 break-words">{shop.name}</h1>
          <p className="flex items-start justify-center gap-2 text-body text-gray">
            <MapPin aria-hidden className="mt-0.5 size-5 shrink-0" />
            <span className="min-w-0 break-words">
              {shop.address}
              <br />
              {town}
            </span>
          </p>
          <p className="text-body break-words whitespace-pre-line">{shop.description}</p>

          <section aria-label={t("contact")} className="flex w-full flex-col gap-3 border-t border-border pt-4">
            {call && (
              <a href={call} className={buttonVariants({ size: "lg" })}>
                <Phone aria-hidden className="size-6 shrink-0" />
                {t("call")}
              </a>
            )}
            {whatsapp && (
              <a href={whatsapp} rel="noopener noreferrer" target="_blank" className={buttonVariants({ variant: "secondary", size: "lg" })}>
                <MessageCircle aria-hidden className="size-6 shrink-0" />
                {t("whatsapp")}
              </a>
            )}
            {chat}
            {/* Le numéro reste lisible et se copie, même sans application d'appel. */}
            <p dir="ltr" className="text-body text-dark">
              {shop.phone}
            </p>
          </section>
        </article>

        {products && products.length > 0 ? (
          <section className="flex w-full flex-col gap-4" data-shop-products>
            <h2 className="text-center text-h2">{t("productsTitle")}</h2>
            <ProductGrid products={products} />
          </section>
        ) : (
          <Card className="flex w-full max-w-2xl items-center gap-4 p-4">
            <Sprout aria-hidden className="size-10 shrink-0 text-primary" />
            <p className="text-body text-gray">{t("noProducts")}</p>
          </Card>
        )}
      </main>
    </div>
  );
}
