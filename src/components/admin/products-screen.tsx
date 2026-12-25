import { Ban, Check, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/i18n/navigation";
import { moderateProductAction, rejectProductAction } from "@/services/admin/content-actions";
import type { Page } from "@/services/admin/list";
import type { AdminProduct, ProductStatus } from "@/services/admin/shops";

import { ActionButton } from "./action-button";
import { AdminShell } from "./admin-shell";
import { FilterTabs, RecordCard, RecordList } from "./list-parts";

const badges = {
  published: { variant: "success", icon: Check },
  suspended: { variant: "warning", icon: Ban },
  rejected: { variant: "error", icon: Trash2 },
} as const;

type ProductsScreenProps = { page: Page<AdminProduct>; state: ProductStatus; admin: boolean };

/** Les produits : suspendre le temps de vérifier, ou retirer un produit non conforme. */
export function ProductsScreen({ page, state, admin }: ProductsScreenProps) {
  const t = useTranslations("admin.products");
  const href = (etat: ProductStatus, suite?: string) => ({
    pathname: "/admin/produits" as const,
    query: { etat, ...(suite ? { suite } : {}) },
  });

  return (
    <AdminShell title={t("title")} current="products" admin={admin}>
      <FilterTabs
        label={t("title")}
        items={(["published", "suspended", "rejected"] as const).map((etat) => ({
          href: href(etat),
          text: t(`tabs.${etat}`),
          active: state === etat,
        }))}
      />
      <ClientMessages namespaces={["admin"]}>
        <RecordList empty={t("empty")} count={page.items.length} next={page.nextCursor ? href(state, page.nextCursor) : null}>
          {page.items.map((product) => (
            <RecordCard
              key={product.id}
              title={product.name}
              image={product.photoUrl}
              badges={
                <Badge variant={badges[product.status].variant} icon={badges[product.status].icon}>
                  {t(`tabs.${product.status}`)}
                </Badge>
              }
              lines={[product.description, t("shop", { name: product.shop }), product.city]}
            >
              {product.status === "published" && (
                <Link href={{ pathname: "/marketplace/[id]", params: { id: product.id } }} prefetch={false} className="self-center px-2">
                  {t("see")}
                </Link>
              )}
              {product.status !== "rejected" && (
                <>
                  <ActionButton
                    action={moderateProductAction}
                    input={{ id: product.id, suspend: product.status === "published" }}
                    label={t(product.status === "published" ? "suspend" : "restore")}
                    icon={product.status === "published" ? "suspend" : "restore"}
                    title={t(product.status === "published" ? "suspendTitle" : "restoreTitle")}
                    reasonLabel={t("reason")}
                  />
                  <ActionButton
                    action={rejectProductAction}
                    input={{ id: product.id }}
                    label={t("reject")}
                    icon="delete"
                    title={t("rejectTitle")}
                    description={t("rejectDescription")}
                    destructive
                    reasonLabel={t("reason")}
                  />
                </>
              )}
            </RecordCard>
          ))}
        </RecordList>
      </ClientMessages>
    </AdminShell>
  );
}
