import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ShopChat } from "@/components/marketplace/shop-chat";
import { ShopPage } from "@/components/marketplace/shop-page";
import { features } from "@/constants/features";
import { galleryLimits } from "@/constants/gallery";
import { shareCardPath, shareImage } from "@/constants/seo";
import { initLocale } from "@/i18n/server";
import { truncateText } from "@/lib/gallery/text";
import { pageMetadata } from "@/lib/seo/metadata";
import { assetUrl } from "@/lib/seo/urls";
import { shopParamsSchema } from "@/lib/validations/shop";
import { getShopProducts } from "@/services/products/read";
import { getPublicShop } from "@/services/shops/read";

// Préparée à la première visite, puis relue une fois par minute : une boutique échue disparaît.
export const revalidate = 60;

export function generateStaticParams() {
  return [];
}

type Props = PageProps<"/[locale]/boutique/[id]">;

async function shopOf(params: Props["params"]) {
  const locale = await initLocale(params);
  const parsed = shopParamsSchema.safeParse({ id: (await params).id });
  return { locale, shop: parsed.success ? await getPublicShop(parsed.data.id) : null };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, shop } = await shopOf(params);
  if (!shop) return { robots: { index: false, follow: false } };

  return pageMetadata(locale, {
    href: { pathname: "/boutique/[id]", params: { id: shop.id } },
    title: `${shop.name} — ${shop.city}`,
    description: truncateText(shop.description, galleryLimits.descriptionChars),
    // Le logo quand il y en a un ; sinon une image dessinée avec le nom et la ville.
    ...(shop.logo ? { image: shop.logo } : { image: assetUrl(shareCardPath("shop", shop.id, locale)), imageSize: shareImage }),
  });
}

export default async function PublicShopPage({ params }: Props) {
  const { shop } = await shopOf(params);
  if (!shop) notFound();

  const products = features.marketplace ? await getShopProducts(shop.id) : null;
  return (
    <ShopPage
      shop={shop}
      products={products?.items ?? null}
      chat={features.messaging && <ShopChat shopId={shop.id} shopName={shop.name} />}
    />
  );
}
