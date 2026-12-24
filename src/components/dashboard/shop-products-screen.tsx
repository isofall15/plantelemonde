import { ArrowLeft, CircleCheck, Eye, EyeOff, MessageCircle, MousePointerClick, Pencil, Plus, ShieldAlert, Sprout } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { DeleteProduct } from "@/components/marketplace/delete-product";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { MediaFrame } from "@/components/ui/media-frame";
import { productLimits } from "@/constants/products";
import { Link } from "@/i18n/navigation";
import { formatPrice } from "@/lib/products/price";
import type { OwnProduct } from "@/services/products/own";
import type { MyShop } from "@/services/shops/read";

import { DashboardShell } from "./dashboard-shell";

// Un état se reconnaît à trois choses à la fois : son pictogramme, sa couleur et son nom.
const statusLooks = {
  published: { variant: "success", icon: CircleCheck },
  hidden: { variant: "warning", icon: EyeOff },
  suspended: { variant: "error", icon: ShieldAlert },
  rejected: { variant: "error", icon: ShieldAlert },
} as const;

type ShopProductsScreenProps = {
  shop: MyShop;
  products: OwnProduct[];
  /** Ceux qui comptent dans la limite. */
  active: number;
};

/** Les produits d'une boutique : combien, leur état, ce qu'ils ont suscité, et de quoi les gérer. */
export function ShopProductsScreen({ shop, products, active }: ShopProductsScreenProps) {
  const t = useTranslations("dashboard.products");
  const card = useTranslations("marketplace.card");
  const locale = useLocale();
  const open = shop.state === "active" || shop.state === "expiring";
  const full = active >= productLimits.perShop;

  return (
    <DashboardShell title={t("title", { shop: shop.name })} current="shops">
      <Link
        href={{ pathname: "/dashboard/boutiques/[id]", params: { id: shop.id } }}
        prefetch={false}
        className="inline-flex min-h-12 items-center gap-2 self-start text-button"
      >
        <ArrowLeft aria-hidden className="size-5 rtl:rotate-180" />
        {t("back")}
      </Link>

      <p className="text-center text-button" data-product-count>
        {t("count", { count: active, max: productLimits.perShop })}
      </p>
      {!open && <Alert variant="warning" title={t("inactive")} />}
      {open && full && <Alert variant="info" title={t("limit", { max: productLimits.perShop })} />}
      {open && !full && (
        <Link
          href={{ pathname: "/dashboard/boutiques/[id]/produits/nouveau", params: { id: shop.id } }}
          prefetch={false}
          className={buttonVariants({ variant: "accent", size: "lg" })}
        >
          <Plus aria-hidden className="size-6 shrink-0" />
          {t("add")}
        </Link>
      )}

      {products.length === 0 ? (
        <EmptyState icon={Sprout} title={t("empty")} />
      ) : (
        <ClientMessages namespaces={["dashboard.products.remove"]}>
          <ul className="flex flex-col gap-3">
            {products.map((product) => {
              const status = product.status === "published" && !open ? "hidden" : product.status;
              return (
                <li key={product.id}>
                  <Card className="flex flex-col gap-3 p-4" data-own-product={status}>
                    <div className="flex items-start gap-3">
                      <span className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary-soft text-primary">
                        {product.photo ? (
                          <MediaFrame src={product.photo.thumbnail.src} alt={card("photo", { name: product.name })} ratio="1/1" width={96} height={96} />
                        ) : (
                          <Sprout aria-hidden className="size-10" />
                        )}
                      </span>
                      <div className="flex min-w-0 flex-col items-start gap-1">
                        <h2 className="text-h3 break-words">{product.name}</h2>
                        <p className="text-button text-primary">{formatPrice(product.price, product.currency, locale)}</p>
                        <Badge variant={statusLooks[status].variant} icon={statusLooks[status].icon}>
                          {t(`status.${status}`)}
                        </Badge>
                      </div>
                    </div>
                    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-gray">
                      <li className="flex items-center gap-1">
                        <MessageCircle aria-hidden className="size-4 shrink-0" />
                        {t("conversations", { count: product.conversations })}
                      </li>
                      <li className="flex items-center gap-1">
                        <MousePointerClick aria-hidden className="size-4 shrink-0" />
                        {t("clicks", { count: product.whatsappClicks })}
                      </li>
                    </ul>
                    <div className="flex flex-wrap gap-2">
                      {status === "published" && (
                        <Link
                          href={{ pathname: "/marketplace/[id]", params: { id: product.id } }}
                          prefetch={false}
                          className={buttonVariants({ variant: "ghost" })}
                        >
                          <Eye aria-hidden className="size-5 shrink-0" />
                          {t("view")}
                        </Link>
                      )}
                      {open && product.status !== "rejected" && (
                        <Link
                          href={{ pathname: "/dashboard/boutiques/[id]/produits/[productId]", params: { id: shop.id, productId: product.id } }}
                          prefetch={false}
                          className={buttonVariants({ variant: "secondary" })}
                        >
                          <Pencil aria-hidden className="size-5 shrink-0" />
                          {t("edit")}
                        </Link>
                      )}
                      <DeleteProduct productId={product.id} name={product.name} />
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        </ClientMessages>
      )}
      <p className="text-center text-caption text-gray">{t("anonymous")}</p>
    </DashboardShell>
  );
}
