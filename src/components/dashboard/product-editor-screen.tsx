import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { ProductForm } from "@/components/marketplace/product-form";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { productLimits } from "@/constants/products";
import { Link } from "@/i18n/navigation";
import type { ProductCategory } from "@/lib/products/types";
import type { ProductFormValues } from "@/lib/validations/product";
import type { EditableProduct } from "@/services/products/own";
import type { ShopCountry } from "@/services/shops/form";
import type { MyShop } from "@/services/shops/read";

import { DashboardShell } from "./dashboard-shell";

type ProductEditorScreenProps = {
  shop: MyShop;
  categories: ProductCategory[];
  countries: ShopCountry[];
  initial: ProductFormValues;
  /** Absent pour une publication. */
  product?: EditableProduct;
  /** La boutique a déjà tous les produits qu'elle peut avoir (publication seulement). */
  full?: boolean;
};

/** Publier un produit, ou le corriger ; sinon, dire pourquoi ce n'est pas possible. */
export function ProductEditorScreen({ shop, categories, countries, initial, product, full }: ProductEditorScreenProps) {
  const t = useTranslations("dashboard.products");
  const open = shop.state === "active" || shop.state === "expiring";

  return (
    <DashboardShell title={t(product ? "editPageTitle" : "newPageTitle")} current="shops">
      <Link
        href={{ pathname: "/dashboard/boutiques/[id]/produits", params: { id: shop.id } }}
        prefetch={false}
        className="inline-flex min-h-12 items-center gap-2 self-start text-button"
      >
        <ArrowLeft aria-hidden className="size-5 rtl:rotate-180" />
        {t("title", { shop: shop.name })}
      </Link>

      {!open ? (
        <Alert variant="warning" title={t("inactive")} />
      ) : full ? (
        <Alert variant="info" title={t("limit", { max: productLimits.perShop })} />
      ) : (
        <Card className="p-4 md:p-6">
          <ClientMessages namespaces={["dashboard.products"]}>
            <ProductForm
              shopId={shop.id}
              categories={categories}
              countries={countries}
              initial={initial}
              {...(product
                ? {
                    product: {
                      id: product.id,
                      photos: product.photos.map(({ id, photo }) => ({ id, url: photo.thumbnail.src })),
                    },
                  }
                : {})}
            />
          </ClientMessages>
        </Card>
      )}
    </DashboardShell>
  );
}
