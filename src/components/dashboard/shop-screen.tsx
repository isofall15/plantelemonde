import { ArrowLeft, CircleCheck, CircleX, Clock, ExternalLink, Package } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { CloseShop } from "@/components/marketplace/close-shop";
import { ShopForm } from "@/components/marketplace/shop-form";
import { SubscriptionPanel } from "@/components/marketplace/subscription-panel";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { features } from "@/constants/features";
import { subscriptionPrice } from "@/constants/shops";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/payments/money";
import type { ShopState } from "@/lib/shops/period";
import type { ShopFormValues } from "@/lib/validations/shop";
import { formatDate } from "@/lib/utils/format";
import type { ShopCountry } from "@/services/shops/form";
import type { MyShop, SubscriptionPayment, SubscriptionStatus } from "@/services/shops/read";

import { DashboardShell } from "./dashboard-shell";
import { ShopStatusBadge } from "./shop-status";

type ShopScreenProps = {
  shop: MyShop;
  payments: SubscriptionPayment[];
  hasMore: boolean;
  page: number;
  countries: ShopCountry[];
  initial: ShopFormValues;
  subscriptionsOpen: boolean;
  approvedTree: boolean;
  returned: string | null;
};

const alerts = {
  draft: "info",
  expiring: "warning",
  expired: "error",
  moderated: "error",
  closed: "info",
} as const satisfies Partial<Record<ShopState, "info" | "warning" | "error">>;

const paymentLooks = {
  pending: { variant: "info", icon: Clock },
  active: { variant: "success", icon: CircleCheck },
  expired: { variant: "success", icon: CircleCheck },
  cancelled: { variant: "error", icon: CircleX },
} as const satisfies Record<SubscriptionStatus, unknown>;

/** Gérer une boutique : son état, son abonnement, ses informations et ses paiements. */
export function ShopScreen(props: ShopScreenProps) {
  const { shop, payments, hasMore, page, approvedTree } = props;
  const t = useTranslations("dashboard.shops");
  const locale = useLocale();
  const day = (value: string) => formatDate(value, locale);
  const price = formatMoney(subscriptionPrice.amountMinor, subscriptionPrice.currency, locale);
  const euros = formatMoney(subscriptionPrice.euroMinor, "EUR", locale);
  const gone = shop.state === "closed" || shop.state === "moderated";
  const visible = shop.state === "active" || shop.state === "expiring";
  const history = { pathname: "/dashboard/boutiques/[id]", params: { id: shop.id } } as const;

  return (
    <DashboardShell title={shop.name} current="shops">
      <Link href="/dashboard/boutiques" prefetch={false} className="inline-flex min-h-12 items-center gap-2 self-start text-button">
        <ArrowLeft aria-hidden className="size-5 rtl:rotate-180" />
        {t("back")}
      </Link>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <ShopStatusBadge state={shop.state} />
        {shop.paidUntil && visible && <p className="text-caption text-gray">{t("until", { date: day(shop.paidUntil) })}</p>}
      </div>
      {shop.state !== "active" && (
        <Alert
          variant={alerts[shop.state]}
          title={t(`alert.${shop.state}`, { date: shop.paidUntil ? day(shop.paidUntil) : "" })}
        />
      )}
      {visible && (
        <Link
          href={{ pathname: "/boutique/[id]", params: { id: shop.id } }}
          prefetch={false}
          className={buttonVariants({ variant: "secondary", size: "lg" })}
        >
          <ExternalLink aria-hidden className="size-6 shrink-0" />
          {t("view")}
        </Link>
      )}

      {features.marketplace && shop.state !== "closed" && (
        <Link
          href={{ pathname: "/dashboard/boutiques/[id]/produits", params: { id: shop.id } }}
          prefetch={false}
          className={buttonVariants({ size: "lg" })}
        >
          <Package aria-hidden className="size-6 shrink-0" />
          {t("products")}
        </Link>
      )}

      <ClientMessages namespaces={["dashboard.shops"]}>
        {shop.state !== "closed" && (
          <Card className="flex flex-col gap-3 p-4 md:p-6">
            <h2 className="text-h3">{t("subscription.title")}</h2>
            <p className="text-body">{t("subscription.price", { price, euros })}</p>
            <p className="text-caption text-gray">
              {t("subscription.manual")} {visible && t("subscription.early")}
            </p>
            {!approvedTree && <Alert variant="warning" title={t("errors.treeRequired")} />}
            <SubscriptionPanel
              shopId={shop.id}
              open={props.subscriptionsOpen}
              canPay={!gone && approvedTree}
              renewal={shop.paidUntil !== null}
              returned={props.returned}
            />
          </Card>
        )}

        {shop.state !== "closed" && (
          <Card className="flex flex-col gap-4 p-4 md:p-6">
            <h2 className="text-h3">{t("edit")}</h2>
            <ShopForm countries={props.countries} initial={props.initial} shopId={shop.id} currentLogo={shop.logo} />
          </Card>
        )}

        {payments.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-h3">{t("history.title")}</h2>
            <ul className="flex flex-col gap-3">
              {payments.map((payment) => {
                const { variant, icon } = paymentLooks[payment.status];
                return (
                  <li key={payment.id}>
                    <Card className="flex flex-col gap-2 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-button text-dark">{formatMoney(payment.amountMinor, payment.currency, locale)}</p>
                        <Badge variant={variant} icon={icon}>
                          {t(`history.status.${payment.status}`)}
                        </Badge>
                      </div>
                      <p className="text-caption text-gray">
                        {payment.periodStart && payment.expiresAt
                          ? t("history.period", { start: day(payment.periodStart), end: day(payment.expiresAt) })
                          : day(payment.createdAt)}
                      </p>
                    </Card>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap justify-center gap-3">
              {page > 1 && (
                <Link href={{ ...history, query: page > 2 ? { page: String(page - 1) } : {} }} prefetch={false} className={buttonVariants({ variant: "ghost" })}>
                  {t("history.newer")}
                </Link>
              )}
              {hasMore && (
                <Link href={{ ...history, query: { page: String(page + 1) } }} prefetch={false} className={buttonVariants({ variant: "ghost" })}>
                  {t("history.older")}
                </Link>
              )}
            </div>
          </section>
        )}

        {!gone && <CloseShop shopId={shop.id} />}
      </ClientMessages>
    </DashboardShell>
  );
}
