import { Archive, BadgeCheck, Ban, Check, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/i18n/navigation";
import { moderateShopAction, verifyShopAction } from "@/services/admin/content-actions";
import type { Page } from "@/services/admin/list";
import type { AdminShop, ShopStatus } from "@/services/admin/shops";

import { ActionButton } from "./action-button";
import { AdminShell } from "./admin-shell";
import { FilterTabs, RecordCard, RecordList } from "./list-parts";

const badges = {
  draft: { variant: "info", icon: Pencil },
  active: { variant: "success", icon: Check },
  suspended: { variant: "error", icon: Ban },
  closed: { variant: "warning", icon: Archive },
} as const;

const states = ["draft", "active", "suspended", "closed"] as const;

type ShopsScreenProps = { page: Page<AdminShop>; state: ShopStatus | undefined; admin: boolean };

/** Les boutiques : les contrôler, les suspendre, les vérifier. Aucune donnée financière ici. */
export function ShopsScreen({ page, state, admin }: ShopsScreenProps) {
  const t = useTranslations("admin.shops");
  const href = (etat?: ShopStatus, suite?: string) => ({
    pathname: "/admin/boutiques" as const,
    query: { ...(etat ? { etat } : {}), ...(suite ? { suite } : {}) },
  });

  return (
    <AdminShell title={t("title")} current="shops" admin={admin}>
      <FilterTabs
        label={t("title")}
        items={[
          { href: href(), text: t("tabs.all"), active: state === undefined },
          ...states.map((etat) => ({ href: href(etat), text: t(`tabs.${etat}`), active: state === etat })),
        ]}
      />
      <ClientMessages namespaces={["admin"]}>
        <RecordList empty={t("empty")} count={page.items.length} next={page.nextCursor ? href(state, page.nextCursor) : null}>
          {page.items.map((shop) => (
            <RecordCard
              key={shop.id}
              title={shop.name}
              badges={
                <>
                  <Badge variant={badges[shop.status].variant} icon={badges[shop.status].icon}>
                    {t(`status.${shop.status}`)}
                  </Badge>
                  {shop.verified && (
                    <Badge variant="info" icon={BadgeCheck}>
                      {t("verified")}
                    </Badge>
                  )}
                </>
              }
              lines={[
                shop.description,
                [shop.address, shop.city, shop.country].filter(Boolean).join(", "),
                shop.phone,
                t("owner", { name: shop.owner ?? t("nobody") }),
                shop.status === "suspended" ? t(shop.moderated ? "moderated" : "unpaid") : null,
              ]}
            >
              {shop.status === "active" && (
                <Link href={{ pathname: "/boutique/[id]", params: { id: shop.id } }} prefetch={false} className="self-center px-2">
                  {t("see")}
                </Link>
              )}
              {shop.status !== "closed" && !shop.moderated && (
                <ActionButton
                  action={moderateShopAction}
                  input={{ id: shop.id, suspend: true }}
                  label={t("suspend")}
                  icon="suspend"
                  title={t("suspendTitle")}
                  description={t("suspendDescription")}
                  destructive
                  reasonLabel={t("reason")}
                />
              )}
              {shop.moderated && (
                <ActionButton
                  action={moderateShopAction}
                  input={{ id: shop.id, suspend: false }}
                  label={t("restore")}
                  icon="restore"
                  title={t("restoreTitle")}
                  reasonLabel={t("reason")}
                />
              )}
              {admin && shop.status !== "closed" && (
                <ActionButton
                  action={verifyShopAction}
                  input={{ id: shop.id, verified: !shop.verified }}
                  label={t(shop.verified ? "unverify" : "verify")}
                  icon={shop.verified ? "unverify" : "verify"}
                  title={t(shop.verified ? "unverifyTitle" : "verifyTitle")}
                  description={shop.verified ? undefined : t("verifyDescription")}
                />
              )}
            </RecordCard>
          ))}
        </RecordList>
      </ClientMessages>
    </AdminShell>
  );
}
