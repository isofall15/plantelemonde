import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ProductScreen } from "@/components/marketplace/product-screen";
import { features } from "@/constants/features";
import { galleryLimits } from "@/constants/gallery";
import { initLocale } from "@/i18n/server";
import { truncateText } from "@/lib/gallery/text";
import { formatPrice } from "@/lib/products/price";
import { productData, serializeStructuredData } from "@/lib/products/structured-data";
import { pageMetadata } from "@/lib/seo/metadata";
import { pageUrl } from "@/lib/seo/urls";
import { productParamsSchema } from "@/lib/validations/product";
import { getPublicProduct, listCategories } from "@/services/products/read";

// Préparée à la première visite, puis relue une fois par minute : le produit d'une boutique échue
// disparaît.
export const revalidate = 60;

export function generateStaticParams() {
  return [];
}

type Props = PageProps<"/[locale]/marketplace/[id]">;

async function productOf(params: Props["params"]) {
  const locale = await initLocale(params);
  const parsed = productParamsSchema.safeParse({ id: (await params).id });
  return { locale, product: features.marketplace && parsed.success ? await getPublicProduct(parsed.data.id) : null };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, product } = await productOf(params);
  if (!product) return { robots: { index: false, follow: false } };
  const [photo] = product.photos;

  return pageMetadata(locale, {
    href: { pathname: "/marketplace/[id]", params: { id: product.id } },
    title: `${product.name} — ${formatPrice(product.price, product.currency, locale)}`,
    description: truncateText(product.description, galleryLimits.descriptionChars),
    ...(photo ? { image: photo.medium.src } : {}),
  });
}

export default async function ProductPage({ params }: Props) {
  const { locale, product } = await productOf(params);
  if (!product) notFound();

  const categories = await listCategories(locale);
  const category = categories.find(({ id }) => id === product.categoryId)?.name ?? "";
  const url = pageUrl(locale, { pathname: "/marketplace/[id]", params: { id: product.id } });

  return (
    <ProductScreen
      product={product}
      category={category}
      structuredData={serializeStructuredData(productData(product, { url, category }))}
    />
  );
}
